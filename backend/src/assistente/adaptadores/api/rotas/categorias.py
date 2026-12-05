"""`/categorias` (RF-04) e `/regras` (RF-06)."""

from typing import Annotated

from fastapi import APIRouter, Query, Response

from assistente.adaptadores.api.dtos import (
    AtualizarCategoriaEntrada,
    CategoriaDto,
    NovaCategoriaEntrada,
    RegraDto,
    RegraEntrada,
)
from assistente.adaptadores.api.erros import Problema
from assistente.adaptadores.api.rotas import EXIGE_SESSAO, PREFIXO, RepoDep
from assistente.aplicacao import categorias as casos

__all__ = ["router"]

router = APIRouter(prefix=PREFIXO, dependencies=EXIGE_SESSAO)

_P = {"model": Problema}


@router.get("/categorias", response_model=list[CategoriaDto], tags=["categorias"], summary="Lista")
def listar(repo: RepoDep, incluir_inativas: bool = False) -> list[CategoriaDto]:
    return [CategoriaDto.de(c) for c in casos.listar_categorias(repo, incluir_inativas)]


@router.post(
    "/categorias",
    status_code=201,
    response_model=CategoriaDto,
    tags=["categorias"],
    responses={409: _P, 422: _P},
    summary="Cria uma categoria",
)
def criar(entrada: NovaCategoriaEntrada, repo: RepoDep) -> CategoriaDto:
    return CategoriaDto.de(casos.criar_categoria(repo, entrada.nome, entrada.tipo))


@router.patch(
    "/categorias/{categoria_id}",
    response_model=CategoriaDto,
    tags=["categorias"],
    responses={404: _P, 409: _P, 422: _P},
    summary="Renomeia, ativa/desativa e/ou marca investimento (tudo ou nada)",
)
def atualizar(categoria_id: int, entrada: AtualizarCategoriaEntrada, repo: RepoDep) -> CategoriaDto:
    with repo.transacao():
        categoria = casos.obter_categoria(repo, categoria_id)
        if entrada.ativa is False:
            categoria = casos.desativar_categoria(repo, categoria_id)
        elif entrada.ativa is True:
            categoria = casos.ativar_categoria(repo, categoria_id)
        if entrada.nome is not None:
            categoria = casos.renomear_categoria(repo, categoria_id, entrada.nome)
        if entrada.investimento is not None:
            categoria = casos.definir_investimento(repo, categoria_id, entrada.investimento)
    return CategoriaDto.de(categoria)


@router.delete(
    "/categorias/{categoria_id}",
    status_code=204,
    response_class=Response,
    tags=["categorias"],
    responses={404: _P, 409: _P, 422: _P},
    summary="Exclui (em uso exige mover_para)",
)
def excluir(
    categoria_id: int,
    repo: RepoDep,
    mover_para: Annotated[int | None, Query(ge=1)] = None,
) -> Response:
    with repo.transacao():
        casos.excluir_categoria(repo, categoria_id, mover_para=mover_para)
    return Response(status_code=204)


@router.get("/regras", response_model=list[RegraDto], tags=["regras"], summary="Lista as regras")
def listar_regras(repo: RepoDep) -> list[RegraDto]:
    return [RegraDto.de(r) for r in repo.regras.listar()]


@router.patch(
    "/regras/{regra_id}",
    response_model=RegraDto,
    tags=["regras"],
    responses={404: _P, 422: _P},
    summary="Ativa/desativa uma regra",
)
def atualizar_regra(regra_id: int, entrada: RegraEntrada, repo: RepoDep) -> RegraDto:
    return RegraDto.de(repo.regras.definir_ativa(regra_id, entrada.ativa))


@router.delete(
    "/regras/{regra_id}",
    status_code=204,
    response_class=Response,
    tags=["regras"],
    responses={404: _P},
    summary="Exclui uma regra",
)
def excluir_regra(regra_id: int, repo: RepoDep) -> Response:
    repo.regras.excluir(regra_id)
    return Response(status_code=204)
