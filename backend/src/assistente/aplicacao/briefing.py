"""Gera e grava o resumo do dia (RF-06) ao fim de cada coleta de mercado.

Usa so portas: le do `RepositorioMercado` os ultimos indicadores, os ativos
acompanhados e as manchetes; o dominio monta os fatos e valida a resposta da IA.
IA desligada, com erro, JSON invalido ou numero fora dos fatos -> texto deterministico.
O briefing gravado traz `fatos_json` (auditoria e Fase 3).

Ativos: entram no maximo `MAX_ATIVOS` (12), os MAIS RELEVANTES do dia: ordenados por
|variacao no dia| decrescente (sem variacao vao por ultimo; empate mantem a ordem da
lista do usuario). Indicadores do BCB: taxas (Selic, CDI, IPCA) e o dolar PTAX como
valor em R$ (`grandeza=valor`).

Privacidade (RNF-01): so le dados publicos de mercado (nunca transacoes, categorias
ou perfis); os logs trazem so a origem, o motivo e codigos de erro.
"""

import logging
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta

from assistente.dominio.briefing import (
    MAX_ATIVOS,
    MAX_MANCHETES,
    AtivoAtual,
    Fatos,
    IndicadorAtual,
    escolher_texto,
    montar_fatos,
    montar_prompt,
)
from assistente.dominio.mercado import (
    INDICADORES_BCB,
    Grandeza,
    Periodicidade,
    SituacaoAtivo,
    anos_antes,
    ipca_12m,
    limpar_serie,
    serie_yahoo,
    variacao_12m,
    variacao_no_dia,
)
from assistente.portas.ia import ErroIA, RedatorIA
from assistente.portas.mercado import Briefing, RepositorioMercado

__all__ = ["gancho_briefing", "gerar_briefing", "ler_fatos"]

_log = logging.getLogger(__name__)

Relogio = Callable[[], datetime]

# Historico lido para as variacoes: 12 meses + folga para feriados.
_FOLGA_DIAS = 15


def _agora_utc() -> datetime:
    return datetime.now(UTC)


def _desde(hoje: date, meses_extra: int = 0) -> date:
    return anos_antes(hoje, 1) - timedelta(days=_FOLGA_DIAS + 31 * meses_extra)


def _indicadores(repo: RepositorioMercado, hoje: date) -> list[IndicadorAtual]:
    atuais = []
    for ind in INDICADORES_BCB:
        mensal = ind.periodicidade is Periodicidade.MENSAL and ind.grandeza is Grandeza.TAXA
        pontos = limpar_serie(repo.serie(ind.serie, desde=_desde(hoje, 2 if mensal else 0)))
        if not pontos:
            continue
        ultimo = pontos[-1]
        assert ultimo.valor_e4 is not None  # limpar_serie remove lacunas
        atuais.append(
            IndicadorAtual(
                codigo=ind.codigo,
                nome=ind.nome,
                periodicidade=ind.periodicidade,
                ultimo_e4=ultimo.valor_e4,
                data=ultimo.data,
                acumulado_12m_e4=ipca_12m(pontos) if mensal else None,
                grandeza=ind.grandeza,
            )
        )
    return atuais


def _ativos(repo: RepositorioMercado, hoje: date) -> list[AtivoAtual]:
    atuais = []
    for ativo in repo.listar_ativos(somente_ativos=True):
        if ativo.situacao is SituacaoAtivo.NAO_ENCONTRADO:
            continue
        pontos = limpar_serie(repo.serie(serie_yahoo(ativo.codigo), desde=_desde(hoje)))
        if not pontos:
            continue
        ultimo = pontos[-1]
        assert ultimo.valor_e4 is not None
        atuais.append(
            AtivoAtual(
                codigo=ativo.codigo,
                nome=ativo.nome,
                valor_e4=ultimo.valor_e4,
                data=ultimo.data,
                variacao_dia_e4=variacao_no_dia(pontos),
                variacao_12m_e4=variacao_12m(pontos),
            )
        )
    # sorted e estavel: empates mantem a ordem do usuario.
    atuais.sort(key=lambda a: -abs(a.variacao_dia_e4) if a.variacao_dia_e4 is not None else 1)
    return atuais[:MAX_ATIVOS]


def ler_fatos(repo: RepositorioMercado, agora: datetime) -> Fatos:
    """Fatos publicos do dia (referencia = data de `agora` em UTC)."""
    hoje = agora.astimezone(UTC).date()
    manchetes = [n.titulo for n in repo.listar_noticias(limite=MAX_MANCHETES)]
    return montar_fatos(hoje, _indicadores(repo, hoje), _ativos(repo, hoje), manchetes)


def _redigir(redator: RedatorIA | None, sistema: str, fatos: str, max_tokens: int) -> str | None:
    if redator is None:
        return None
    try:
        if not redator.esta_online():
            return None
        return redator.redigir(sistema, fatos, max_tokens)
    except ErroIA as erro:
        _log.warning("briefing: ia falhou codigo=%s", erro.codigo)
        return None
    except Exception as erro:  # bug no adaptador nao impede o briefing deterministico
        _log.error("briefing: ia falhou codigo=excecao:%s", type(erro).__name__.lower())
        return None


def gerar_briefing(
    repo: RepositorioMercado,
    redator: RedatorIA | None,
    *,
    relogio: Relogio = _agora_utc,
) -> Briefing:
    """Monta os fatos, pede o texto a IA (se houver) e grava o briefing escolhido."""
    fatos, prompt = montar_prompt(ler_fatos(repo, relogio()))
    resposta = _redigir(redator, prompt.sistema, prompt.fatos, prompt.max_tokens)
    resultado = escolher_texto(fatos, resposta)
    briefing = repo.salvar_briefing(resultado.origem, resultado.texto, fatos.como_dict())
    _log.info(
        "briefing: gravado id=%d origem=%s motivo=%s tokens_estimados=%d",
        briefing.id,
        resultado.origem.value,
        resultado.motivo,
        prompt.tokens_estimados,
    )
    return briefing


def gancho_briefing(
    repo: RepositorioMercado,
    redator: RedatorIA | None,
    *,
    relogio: Relogio = _agora_utc,
) -> Callable[[object], None]:
    """Gancho `apos_coleta`: gera o briefing ao fim de cada coleta (o resultado e ignorado)."""

    def apos_coleta(_resultado: object) -> None:
        gerar_briefing(repo, redator, relogio=relogio)

    return apos_coleta
