"""Worker da fila (RF-07, RF-04, RF-06): `python -m assistente.worker [--uma-vez]`.

A cada iteracao devolve tarefas presas (> 10 min em `processando`) e processa a proxima
tarefa disponivel; sem tarefa, dorme `--intervalo` segundos. Ctrl+C (SIGINT) ou SIGTERM
pedem a parada: a tarefa em andamento termina antes e o worker sai no fim da iteracao
(ocioso, em ate `--intervalo` segundos). Com `--uma-vez`, sai quando nao houver mais
tarefa disponivel agora.

Escopo (Fase 3a, RF-10): o worker atende todos os usuarios. A reivindicacao e global e cada
tarefa de classificacao e processada com o repositorio do DONO dela (`Tarefa.usuario_id`,
via `banco.com_usuario`): so as transacoes, categorias e regras dele. A coleta de mercado
e da casa (`usuario_id` nulo). O `banco` aberto aqui tem o escopo do usuario 1 so para as
operacoes da casa; nada financeiro e lido com esse escopo fora da tarefa do proprio dono.

Despacho por `tarefa.tipo` (RF-04): `classificar` segue o caminho de sempre;
`coletar_mercado` roda `aplicacao.coletar_mercado` com as `fontes` injetadas e, ao fim,
o gancho `apos_coleta` gera o resumo do dia (`aplicacao.briefing`, RF-06). Sem fontes, a
tarefa de coleta vai direto a `falhou` com `fontes_nao_configuradas` (sem novas
tentativas nem pausa); tipo sem processador falha com `tipo_desconhecido`.

`main` liga os coletores reais (BCB, Yahoo e RSS sobre `ClienteSeguro`, com prazo de
10 s por requisicao, entao nenhuma thread de coleta fica presa por muito tempo) e o
redator do briefing (mesmo servidor de IA do classificador). O agendador (dias uteis
09:00 e 18:30, UTC-03:00) so roda no modo continuo: `--uma-vez` processa apenas o que ja
esta na fila. Testes injetam `fabrica_fontes`/`fabrica_redator` (nunca rede).

Privacidade (RNF-01): os logs trazem so ids, contagens, codigos e duracoes.
"""

import argparse
import logging
import signal
import sys
import time
from collections.abc import Callable, Sequence
from types import FrameType

from assistente.adaptadores.ia.lmstudio import ClassificadorLMStudio
from assistente.adaptadores.ia.redator_lmstudio import RedatorLMStudio
from assistente.adaptadores.mercado import ClienteSeguro, FonteBCB, FonteRSS, FonteYahoo
from assistente.adaptadores.mercado.rede_segura import TIMEOUT_SEGUNDOS
from assistente.adaptadores.sqlite.conexao import Relogio, agora_utc
from assistente.adaptadores.sqlite.repositorios import BancoSqlite, abrir_banco_da_config
from assistente.aplicacao.agendador import Agendador
from assistente.aplicacao.briefing import gancho_briefing
from assistente.aplicacao.classificar import ProcessadorTarefa, processar_proxima_tarefa
from assistente.aplicacao.coletar_mercado import (
    AposColeta,
    FontesMercado,
    ResultadoColeta,
    processar_tarefa_coleta,
)
from assistente.config import PADRAO_IA_TIMEOUT, Config, carregar_config
from assistente.portas.fila import TIPO_COLETAR_MERCADO, Tarefa
from assistente.portas.ia import ClassificadorIA, RedatorIA

__all__ = [
    "INTERVALO_PADRAO",
    "PAUSA_APOS_FALHA",
    "Parada",
    "criar_fontes_reais",
    "executar",
    "main",
]

_log = logging.getLogger(__name__)

INTERVALO_PADRAO = 5.0
PAUSA_APOS_FALHA = 5.0
TIMEOUT_IA = float(PADRAO_IA_TIMEOUT)  # RNF-04 (sobrescrito por ASSISTENTE_IA_TIMEOUT)

Dormir = Callable[[float], None]
FabricaFontes = Callable[[], FontesMercado | None]
FabricaRedator = Callable[[Config], RedatorIA | None]


def criar_fontes_reais(rede: ClienteSeguro) -> FontesMercado:
    """Coletores reais (#27) sobre um cliente seguro com prazo por requisicao."""
    return FontesMercado(
        indicadores=FonteBCB(rede),
        cotacoes=FonteYahoo(rede),
        noticias=FonteRSS(rede),
    )


class Parada:
    """Sinal de parada cooperativa (SIGTERM/SIGINT pedem para sair apos a tarefa atual)."""

    def __init__(self) -> None:
        self.pedida = False

    def pedir(self, signum: int | None = None, _frame: FrameType | None = None) -> None:
        self.pedida = True

    def __call__(self) -> bool:
        return self.pedida


def _codigo_excecao(erro: BaseException) -> str:
    return f"excecao:{type(erro).__name__.lower()}"


def _nada_apos_coleta(_resultado: ResultadoColeta) -> None:
    return None


def executar(
    banco: BancoSqlite,
    ia: ClassificadorIA,
    *,
    uma_vez: bool = False,
    intervalo: float = INTERVALO_PADRAO,
    pausa_falha: float = PAUSA_APOS_FALHA,
    dormir: Dormir | None = None,
    relogio: Relogio = agora_utc,
    parar: Callable[[], bool] = lambda: False,
    fontes: FontesMercado | None = None,
    agendador: Agendador | None = None,
    apos_coleta: AposColeta | None = None,
) -> int:
    """Laco principal; devolve quantas tarefas foram processadas."""
    if dormir is None:
        dormir = time.sleep
    processadas = 0

    def coletar(tarefa: Tarefa) -> bool:
        return processar_tarefa_coleta(
            banco.fila,
            banco.mercado,
            tarefa,
            fontes,
            apos_coleta=apos_coleta or _nada_apos_coleta,
            relogio=relogio,
        )

    processadores: dict[str, ProcessadorTarefa] = {TIPO_COLETAR_MERCADO: coletar}
    try:
        while not parar():
            houve_falha = False

            def sinalizar_falha() -> None:
                nonlocal houve_falha
                houve_falha = True

            try:
                if agendador is not None:
                    agendador.verificar()  # nunca propaga: erro do banco so vira codigo
                devolvidas = banco.fila.recuperar_presas(relogio())
                if devolvidas:
                    _log.warning("worker: tarefas_presas_devolvidas=%d", devolvidas)
                trabalhou = processar_proxima_tarefa(
                    banco,
                    banco.fila,
                    ia,
                    ao_falhar=sinalizar_falha,
                    processadores=processadores,
                )
            except Exception as erro:  # falha inesperada: registra so o codigo e segue
                _log.error("worker: erro codigo=%s", _codigo_excecao(erro))
                trabalhou = False
            if trabalhou:
                processadas += 1
                if houve_falha and not uma_vez and not parar():
                    dormir(pausa_falha)
                continue
            if uma_vez:
                break
            dormir(intervalo)
    except KeyboardInterrupt:
        _log.info("worker: interrompido")
    _log.info("worker: encerrado processadas=%d", processadas)
    return processadas


def _argumentos(argv: Sequence[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="python -m assistente.worker")
    parser.add_argument(
        "--uma-vez",
        action="store_true",
        help="processa ate nao haver tarefa disponivel e sai",
    )
    parser.add_argument(
        "--intervalo",
        type=float,
        default=INTERVALO_PADRAO,
        help="segundos de espera quando a fila esta vazia (padrao: 5)",
    )
    args = parser.parse_args(argv)
    if args.intervalo <= 0:
        parser.error("--intervalo deve ser positivo")
    return args


def main(
    argv: Sequence[str] | None = None,
    *,
    fabrica_ia: Callable[[str, str], ClassificadorIA] | None = None,
    fabrica_fontes: FabricaFontes | None = None,
    fabrica_redator: FabricaRedator | None = None,
    dormir: Dormir | None = None,
    relogio: Relogio = agora_utc,
) -> int:
    args = _argumentos(argv)
    if not logging.getLogger().handlers:
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config = carregar_config()
    parada = Parada()
    banco = abrir_banco_da_config(config, relogio)  # aplica as migracoes pendentes
    # Ctrl+C (SIGINT) e SIGTERM pedem parada cooperativa: a tarefa atual termina antes.
    anterior_term = signal.signal(signal.SIGTERM, parada.pedir)
    anterior_int = signal.signal(signal.SIGINT, parada.pedir)
    lmstudio: ClassificadorLMStudio | None = None
    redator_real: RedatorLMStudio | None = None
    rede: ClienteSeguro | None = None
    try:
        if fabrica_ia is not None:
            ia = fabrica_ia(config.ia_url, config.ia_modelo)
        else:
            lmstudio = ClassificadorLMStudio(
                config.ia_url,
                config.ia_modelo,
                timeout=float(config.ia_timeout),
                chave=config.ia_chave,
                prefill=config.ia_prefill,
            )
            ia = lmstudio
        if fabrica_fontes is not None:
            fontes = fabrica_fontes()
        else:
            rede = ClienteSeguro(timeout=TIMEOUT_SEGUNDOS)
            fontes = criar_fontes_reais(rede)
        redator: RedatorIA | None
        if fabrica_redator is not None:
            redator = fabrica_redator(config)
        else:
            redator_real = RedatorLMStudio(
                config.ia_url,
                config.ia_modelo,
                timeout=float(config.ia_timeout),
                chave=config.ia_chave,
                prefill=config.ia_prefill,
            )
            redator = redator_real
        agendador = (
            Agendador(banco.fila, banco.mercado, relogio)
            if fontes is not None and not args.uma_vez
            else None
        )
        _log.info(
            "worker: iniciado uma_vez=%s intervalo_s=%s coleta=%s agendador=%s",
            args.uma_vez,
            args.intervalo,
            fontes is not None,
            agendador is not None,
        )
        executar(
            banco,
            ia,
            uma_vez=args.uma_vez,
            intervalo=args.intervalo,
            dormir=dormir,
            relogio=relogio,
            parar=parada,
            fontes=fontes,
            agendador=agendador,
            apos_coleta=gancho_briefing(banco.mercado, redator, relogio=relogio),
        )
    finally:
        if lmstudio is not None:
            lmstudio.close()
        if redator_real is not None:
            redator_real.close()
        if rede is not None:
            rede.close()
        banco.fechar()
        signal.signal(signal.SIGTERM, anterior_term)
        signal.signal(signal.SIGINT, anterior_int)
    return 0


if __name__ == "__main__":
    sys.exit(main())
