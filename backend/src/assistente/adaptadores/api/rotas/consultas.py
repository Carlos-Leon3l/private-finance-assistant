"""Consultas: `/contas`, `/transacoes` (lista + correcao, RF-04/RF-06), `/resumo` (RF-08)
e `/meses` (meses com transacoes, para o seletor do site)."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query

from assistente.adaptadores.api.dtos import (
    PADRAO_MES,
    AnaliseDto,
    ContaDto,
    CorrecaoDto,
    CorrecaoEntrada,
    MesDto,
    PaginaTransacoesDto,
    ResumoDto,
    TransacaoDto,
)
from assistente.adaptadores.api.erros import ErroApi, Problema
from assistente.adaptadores.api.rotas import EXIGE_SESSAO, PREFIXO, RepoDep
from assistente.aplicacao.analise import analisar
from assistente.aplicacao.corrigir_categoria import corrigir_categoria
from assistente.aplicacao.meses import listar_meses
from assistente.aplicacao.resumo import resumo_do_mes
from assistente.dominio.analise import PeriodoInvalido
from assistente.dominio.transacao import Estado, Sinal
from assistente.portas.repositorio import MAX_POR_PAGINA, FiltroTransacoes

__all__ = ["router"]

router = APIRouter(prefix=PREFIXO, dependencies=EXIGE_SESSAO)

TAMANHO_MAXIMO_BUSCA = 100
_ERROS = {404: {"model": Problema}, 422: {"model": Problema}}

Mes = Annotated[str, Query(pattern=PADRAO_MES, description="mes no formato AAAA-MM")]


@router.get("/contas", response_model=list[ContaDto], tags=["contas"], summary="Lista as contas")
def listar_contas(repo: RepoDep) -> list[ContaDto]:
    return [ContaDto.de(c) for c in repo.contas.listar_contas()]


@router.get(
    "/transacoes",
    response_model=PaginaTransacoesDto,
    tags=["transacoes"],
    responses={422: {"model": Problema}},
    summary="Lista transacoes (data desc) com filtros e paginacao",
)
def listar_transacoes(
    repo: RepoDep,
    mes: Annotated[str | None, Query(pattern=PADRAO_MES, description="AAAA-MM")] = None,
    de: Annotated[date | None, Query(description="AAAA-MM-DD inclusivo; sem `mes`")] = None,
    ate: Annotated[date | None, Query(description="AAAA-MM-DD inclusivo; sem `mes`")] = None,
    categoria_id: Annotated[int | None, Query(ge=1)] = None,
    estado: Estado | None = None,
    sinal: Sinal | None = None,
    busca: Annotated[str | None, Query(max_length=TAMANHO_MAXIMO_BUSCA)] = None,
    possivel_duplicata: Annotated[
        bool | None,
        Query(description="true: so as marcadas como possivel duplicata; false: so as demais"),
    ] = None,
    pagina: Annotated[int, Query(ge=1)] = 1,
    por_pagina: Annotated[int, Query(ge=1, le=MAX_POR_PAGINA)] = 50,
) -> PaginaTransacoesDto:
    if mes is not None and (de is not None or ate is not None):
        raise ErroApi(422, "filtro_invalido", "mes e exclusivo com de/ate")
    if de is not None and ate is not None and ate < de:
        raise ErroApi(422, "filtro_invalido", "ate nao pode ser anterior a de")
    filtros = FiltroTransacoes(
        mes=mes,
        de=de,
        ate=ate,
        categoria_id=categoria_id,
        estado=estado,
        sinal=sinal,
        busca=busca,
        possivel_duplicata=possivel_duplicata,
        pagina=pagina,
        por_pagina=por_pagina,
    )
    linhas, total = repo.transacoes.listar(filtros)
    return PaginaTransacoesDto(
        itens=[TransacaoDto.de(t) for t in linhas],
        total=total,
        pagina=pagina,
        por_pagina=por_pagina,
    )


@router.patch(
    "/transacoes/{transacao_id}",
    response_model=CorrecaoDto,
    tags=["transacoes"],
    responses=_ERROS,
    summary="Corrige a categoria (e, por padrao, cria uma regra)",
)
def corrigir(transacao_id: int, entrada: CorrecaoEntrada, repo: RepoDep) -> CorrecaoDto:
    resultado = corrigir_categoria(
        repo, transacao_id, entrada.categoria_id, criar_regra=entrada.criar_regra
    )
    return CorrecaoDto.de(resultado)


@router.get(
    "/resumo",
    response_model=ResumoDto,
    tags=["resumo"],
    responses={422: {"model": Problema}},
    summary="Resumo mensal deterministico (centavos)",
)
def resumo(repo: RepoDep, mes: Mes) -> ResumoDto:
    return ResumoDto.de(resumo_do_mes(repo, mes))


@router.get(
    "/meses",
    response_model=list[MesDto],
    tags=["resumo"],
    summary="Meses com transacoes (mais recente primeiro) e seus totais (centavos)",
)
def meses(repo: RepoDep) -> list[MesDto]:
    return [MesDto.de(m) for m in listar_meses(repo)]


@router.get(
    "/analise",
    response_model=AnaliseDto,
    tags=["resumo"],
    responses={422: {"model": Problema}},
    summary="Cubo mes x categoria do periodo, investido, comparativo, metas e insights",
)
def analise(
    repo: RepoDep,
    de: Annotated[date, Query(description="AAAA-MM-DD, inclusivo")],
    ate: Annotated[date, Query(description="AAAA-MM-DD, inclusivo; ate 731 dias apos `de`")],
) -> AnaliseDto:
    try:
        return AnaliseDto.de_resultado(analisar(repo, de, ate))
    except PeriodoInvalido as erro:
        raise ErroApi(422, "periodo_invalido", str(erro)) from None
