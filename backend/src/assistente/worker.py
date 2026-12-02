"""Worker da fila de classificacao (RF-07): `python -m assistente.worker [--uma-vez]`.

A cada iteracao devolve tarefas presas (> 10 min em `processando`) e processa a proxima
tarefa disponivel; sem tarefa, dorme `--intervalo` segundos. Ctrl+C (SIGINT) ou SIGTERM
pedem a parada: a tarefa em andamento termina antes e o worker sai no fim da iteracao
(ocioso, em ate `--intervalo` segundos). Com `--uma-vez`, sai quando nao houver mais
tarefa disponivel agora.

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
from assistente.adaptadores.sqlite.conexao import Relogio, agora_utc
from assistente.adaptadores.sqlite.repositorios import BancoSqlite, abrir_banco_da_config
from assistente.aplicacao.classificar import processar_proxima_tarefa
from assistente.config import carregar_config
from assistente.portas.ia import ClassificadorIA

__all__ = ["INTERVALO_PADRAO", "Parada", "executar", "main"]

_log = logging.getLogger(__name__)

INTERVALO_PADRAO = 5.0
TIMEOUT_IA = 60.0  # RNF-04

Dormir = Callable[[float], None]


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


def executar(
    banco: BancoSqlite,
    ia: ClassificadorIA,
    *,
    uma_vez: bool = False,
    intervalo: float = INTERVALO_PADRAO,
    dormir: Dormir | None = None,
    relogio: Relogio = agora_utc,
    parar: Callable[[], bool] = lambda: False,
) -> int:
    """Laco principal; devolve quantas tarefas foram processadas."""
    if dormir is None:
        dormir = time.sleep
    processadas = 0
    try:
        while not parar():
            try:
                devolvidas = banco.fila.recuperar_presas(relogio())
                if devolvidas:
                    _log.warning("worker: tarefas_presas_devolvidas=%d", devolvidas)
                trabalhou = processar_proxima_tarefa(banco, banco.fila, ia)
            except Exception as erro:  # falha inesperada: registra so o codigo e segue
                _log.error("worker: erro codigo=%s", _codigo_excecao(erro))
                trabalhou = False
            if trabalhou:
                processadas += 1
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
    try:
        if fabrica_ia is not None:
            ia = fabrica_ia(config.ia_url, config.ia_modelo)
        else:
            lmstudio = ClassificadorLMStudio(
                config.ia_url,
                config.ia_modelo,
                timeout=TIMEOUT_IA,
                chave=config.ia_chave,
                prefill=config.ia_prefill,
            )
            ia = lmstudio
        _log.info("worker: iniciado uma_vez=%s intervalo_s=%s", args.uma_vez, args.intervalo)
        executar(
            banco,
            ia,
            uma_vez=args.uma_vez,
            intervalo=args.intervalo,
            dormir=dormir,
            relogio=relogio,
            parar=parada,
        )
    finally:
        if lmstudio is not None:
            lmstudio.close()
        banco.fechar()
        signal.signal(signal.SIGTERM, anterior_term)
        signal.signal(signal.SIGINT, anterior_int)
    return 0


if __name__ == "__main__":
    sys.exit(main())
