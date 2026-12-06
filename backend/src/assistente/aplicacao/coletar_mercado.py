"""Coleta de mercado (RF-03, RF-04, RNF): indicadores do BCB, cotacoes e noticias.

Usa so portas. As buscas na rede rodam em ate `MAX_PARALELO` (4) threads; a gravacao no
banco fica na thread que chamou (a conexao SQLite nao e compartilhada entre threads).
- Cada fonte e isolada: a falha de uma vira um CODIGO em `coletas` (ex.: `timeout`,
  `http_503`, `excecao:valueerror`) e nao impede as outras.
- O prazo TOTAL e `PRAZO_TOTAL` (60 s): a fonte que nao respondeu ate la e registrada
  como `timeout` e a coleta segue sem esperar por ela (cada adaptador ainda tem o proprio
  timeout por requisicao, entao a thread presa termina sozinha).
- Coleta unica (Fase 3a, RF-11): cada codigo distinto da lista da casa e das listas
  pessoais de usuarios `ativo` e buscado UMA vez; a situacao vale para todas as linhas dele.
- Ticker inexistente vai a `nao_encontrado` e nao e buscado de novo ate ser editado;
  outra falha deixa o ativo `indisponivel` (a tela mostra o ultimo valor e a data).
- Ao fim: retencao (30 dias de noticias, 5 anos de cotacoes) e o gancho `apos_coleta`
  (no-op por padrao; o briefing e ligado na #30). Falha no gancho so e registrada.

Privacidade (RNF-01): os logs trazem so contagens, ids e codigos. Para fora do PC vao
apenas codigos de serie, tickers e URLs de feeds, nunca dados do usuario.
"""

import logging
from collections.abc import Callable, Sequence
from concurrent.futures import Future, ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any

from assistente.dominio.mercado import (
    INDICADORES_BCB,
    Indicador,
    Periodicidade,
    SituacaoAtivo,
    serie_yahoo,
)
from assistente.portas.fila import Fila, Tarefa, TarefaObsoleta, sanitizar_codigo_erro
from assistente.portas.mercado import (
    AtivoNaoEncontradoNaFonte,
    ErroFonte,
    FonteCotacoes,
    FonteIndicadores,
    FonteNoticias,
    RepositorioMercado,
)

__all__ = [
    "CODIGO_FONTES_NAO_CONFIGURADAS",
    "CODIGO_TIMEOUT",
    "MAX_PARALELO",
    "PRAZO_TOTAL",
    "AposColeta",
    "FontesMercado",
    "ResultadoColeta",
    "coletar_mercado",
    "processar_tarefa_coleta",
]

_log = logging.getLogger(__name__)

MAX_PARALELO = 4
PRAZO_TOTAL = 60.0
CODIGO_TIMEOUT = "timeout"
CODIGO_FONTES_NAO_CONFIGURADAS = "fontes_nao_configuradas"

# Observacoes pedidas ao BCB: historico de ~5 anos na primeira vez (base 100 de 5 anos
# contra o CDI); depois so o intervalo desde a ultima data guardada, com folga.
_ULTIMAS_INICIAL = {Periodicidade.DIARIA: 1300, Periodicidade.MENSAL: 61}
_ULTIMAS_MINIMO = {Periodicidade.DIARIA: 10, Periodicidade.MENSAL: 3}


@dataclass(frozen=True, slots=True)
class FontesMercado:
    indicadores: FonteIndicadores
    cotacoes: FonteCotacoes
    noticias: FonteNoticias


@dataclass(frozen=True, slots=True)
class ResultadoColeta:
    sucessos: int = 0
    falhas: int = 0
    pontos_gravados: int = 0
    noticias_gravadas: int = 0
    noticias_apagadas: int = 0
    cotacoes_apagadas: int = 0


AposColeta = Callable[[ResultadoColeta], None]
Relogio = Callable[[], datetime]


def _nada_apos_coleta(_resultado: ResultadoColeta) -> None:
    return None


def _agora_utc() -> datetime:
    return datetime.now(UTC)


def _codigo(erro: BaseException) -> str:
    if isinstance(erro, ErroFonte):
        return erro.codigo
    return sanitizar_codigo_erro(f"excecao:{type(erro).__name__.lower()}")


@dataclass(frozen=True, slots=True)
class _Pedido:
    fonte: str  # chave em `coletas` (`bcb:432`, `yahoo:^BVSP`, `rss:3`)
    buscar: Callable[[], Sequence[Any]]
    gravar: Callable[[Sequence[Any]], int]
    ticker: str | None = None  # ativo acompanhado (situacao ok/indisponivel/nao_encontrado)
    noticias: bool = False


def _ultimas(indicador: Indicador, ultima: date | None, hoje: date) -> int:
    inicial = _ULTIMAS_INICIAL[indicador.periodicidade]
    if ultima is None:
        return inicial
    dias = max((hoje - ultima).days, 0)
    faltam = dias + 5 if indicador.periodicidade is Periodicidade.DIARIA else dias // 28 + 2
    return min(inicial, max(_ULTIMAS_MINIMO[indicador.periodicidade], faltam))


def _pedidos(repo: RepositorioMercado, fontes: FontesMercado, hoje: date) -> list[_Pedido]:
    pedidos: list[_Pedido] = []
    for ind in INDICADORES_BCB:
        ultimas = _ultimas(ind, repo.ultima_data(ind.serie), hoje)
        pedidos.append(
            _Pedido(
                fonte=ind.serie,
                buscar=lambda sgs=ind.sgs, n=ultimas: fontes.indicadores.buscar_indicador(sgs, n),
                gravar=lambda pontos, s=ind.serie: repo.gravar_cotacoes(s, pontos),
            )
        )
    for ativo in repo.ativos_para_coleta():
        if ativo.situacao is SituacaoAtivo.NAO_ENCONTRADO:
            continue  # sem nova tentativa ate o usuario editar o ativo
        serie = serie_yahoo(ativo.codigo)
        intervalo = "5y" if repo.ultima_data(serie) is None else "1mo"
        pedidos.append(
            _Pedido(
                fonte=serie,
                buscar=lambda t=ativo.codigo, i=intervalo: fontes.cotacoes.buscar_cotacoes(t, i),
                gravar=lambda pontos, s=serie: repo.gravar_cotacoes(s, pontos),
                ticker=ativo.codigo,
            )
        )
    for fonte in repo.listar_fontes(somente_ativas=True):
        pedidos.append(
            _Pedido(
                fonte=f"rss:{fonte.id}",
                buscar=lambda u=fonte.url: fontes.noticias.buscar_noticias(u),
                gravar=lambda itens, i=fonte.id: repo.gravar_noticias(i, itens),
                noticias=True,
            )
        )
    return pedidos


def coletar_mercado(
    repo: RepositorioMercado,
    fontes: FontesMercado,
    *,
    apos_coleta: AposColeta = _nada_apos_coleta,
    prazo: float = PRAZO_TOTAL,
    max_paralelo: int = MAX_PARALELO,
    relogio: Relogio = _agora_utc,
) -> ResultadoColeta:
    """Coleta todas as fontes e grava o que chegou. Erro do BANCO propaga (a tarefa falha
    e e tentada de novo); erro de FONTE so e registrado em `coletas`."""
    pedidos = _pedidos(repo, fontes, relogio().astimezone(UTC).date())
    executor = ThreadPoolExecutor(max_workers=max(1, min(max_paralelo, MAX_PARALELO)))
    try:
        futuros: list[Future[Sequence[Any]]] = [executor.submit(p.buscar) for p in pedidos]
        wait(futuros, timeout=prazo)
    finally:
        # Nao espera threads presas: o prazo total vale mesmo com fonte que nao responde.
        executor.shutdown(wait=False, cancel_futures=True)

    sucessos = falhas = pontos = noticias = 0
    for pedido, futuro in zip(pedidos, futuros, strict=True):
        codigo: str | None
        situacao = SituacaoAtivo.OK
        if not futuro.done() or futuro.cancelled():
            codigo = CODIGO_TIMEOUT
            situacao = SituacaoAtivo.INDISPONIVEL
        else:
            erro = futuro.exception()
            if erro is None:
                try:
                    gravados = pedido.gravar(futuro.result())
                    codigo = None
                except Exception as erro_gravar:  # dado invalido vindo da fonte
                    codigo = _codigo(erro_gravar)
                    situacao = SituacaoAtivo.INDISPONIVEL
                    gravados = 0
                if pedido.noticias:
                    noticias += gravados
                else:
                    pontos += gravados
            else:
                codigo = _codigo(erro)
                situacao = (
                    SituacaoAtivo.NAO_ENCONTRADO
                    if isinstance(erro, AtivoNaoEncontradoNaFonte)
                    else SituacaoAtivo.INDISPONIVEL
                )
        repo.registrar_coleta(pedido.fonte, codigo)
        if pedido.ticker is not None:
            repo.marcar_situacao_ativo(pedido.ticker, situacao)
        if codigo is None:
            sucessos += 1
        else:
            falhas += 1
            _log.warning("coleta: fonte falhou codigo=%s", codigo)

    noticias_apagadas, cotacoes_apagadas = repo.aplicar_retencao()
    resultado = ResultadoColeta(
        sucessos=sucessos,
        falhas=falhas,
        pontos_gravados=pontos,
        noticias_gravadas=noticias,
        noticias_apagadas=noticias_apagadas,
        cotacoes_apagadas=cotacoes_apagadas,
    )
    _log.info(
        "coleta: fontes=%d sucessos=%d falhas=%d pontos=%d noticias=%d apagadas=%d/%d",
        len(pedidos),
        sucessos,
        falhas,
        pontos,
        noticias,
        noticias_apagadas,
        cotacoes_apagadas,
    )
    try:
        apos_coleta(resultado)
    except Exception as erro:
        _log.error("coleta: apos_coleta falhou codigo=%s", _codigo(erro))
    return resultado


def processar_tarefa_coleta(
    fila: Fila,
    repo: RepositorioMercado,
    tarefa: Tarefa,
    fontes: FontesMercado | None,
    *,
    apos_coleta: AposColeta = _nada_apos_coleta,
    prazo: float = PRAZO_TOTAL,
    relogio: Relogio = _agora_utc,
) -> bool:
    """Executa a tarefa `coletar_mercado` ja reivindicada. Devolve False so em falha
    TRANSITORIA (o worker pausa antes da proxima tarefa).

    Sem `fontes` (os coletores reais so sao ligados na #30), a tarefa vai direto a
    `falhou` com `fontes_nao_configuradas`, sem novas tentativas nem pausa: nao atrasa a
    classificacao e libera um novo pedido. Nunca propaga erro.
    """
    definitiva = fontes is None
    try:
        if fontes is None:
            codigo = CODIGO_FONTES_NAO_CONFIGURADAS
        else:
            try:
                coletar_mercado(repo, fontes, apos_coleta=apos_coleta, prazo=prazo, relogio=relogio)
                fila.concluir(tarefa)
                return True
            except TarefaObsoleta:
                raise
            except Exception as erro:  # banco indisponivel ou bug: so o codigo
                codigo = _codigo(erro)
        status = fila.registrar_falha(tarefa, codigo, definitiva=definitiva)
        _log.warning(
            "coleta: falha tarefa=%d tentativa=%d codigo=%s status=%s",
            tarefa.id,
            tarefa.tentativas,
            codigo,
            status.value,
        )
    except TarefaObsoleta:
        _log.warning("coleta: tarefa=%d obsoleta; resultado descartado", tarefa.id)
    except Exception as erro_registro:
        _log.error(
            "coleta: tarefa=%d falha ao registrar erro codigo=%s",
            tarefa.id,
            _codigo(erro_registro),
        )
    return definitiva
