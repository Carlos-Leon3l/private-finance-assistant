"""`/orcamentos`: metas mensais por categoria de saida (RF-04)."""

from fastapi import APIRouter, Response

from assistente.adaptadores.api.dtos import OrcamentoDto, OrcamentoEntrada
from assistente.adaptadores.api.erros import Problema
from assistente.adaptadores.api.rotas import EXIGE_SESSAO, PREFIXO, RepoDep
from assistente.aplicacao import orcamentos as casos

__all__ = ["router"]

router = APIRouter(prefix=PREFIXO, dependencies=EXIGE_SESSAO)

_P = {"model": Problema}


@router.get(
    "/orcamentos", response_model=list[OrcamentoDto], tags=["orcamentos"], summary="Lista as metas"
)
def listar(repo: RepoDep) -> list[OrcamentoDto]:
    return [OrcamentoDto.de(o) for o in casos.listar_orcamentos(repo)]


@router.put(
    "/orcamentos/{categoria_id}",
    response_model=OrcamentoDto,
    tags=["orcamentos"],
    responses={404: _P, 422: _P},
    summary="Define (ou troca) a meta mensal de uma categoria de saida",
)
def definir(categoria_id: int, entrada: OrcamentoEntrada, repo: RepoDep) -> OrcamentoDto:
    return OrcamentoDto.de(casos.definir_orcamento(repo, categoria_id, entrada.limite_centavos))


@router.delete(
    "/orcamentos/{categoria_id}",
    status_code=204,
    response_class=Response,
    tags=["orcamentos"],
    responses={404: _P},
    summary="Remove a meta de uma categoria",
)
def remover(categoria_id: int, repo: RepoDep) -> Response:
    casos.remover_orcamento(repo, categoria_id)
    return Response(status_code=204)
