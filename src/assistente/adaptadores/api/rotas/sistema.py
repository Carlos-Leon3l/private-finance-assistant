"""`/classificacao/reprocessar` (RF-07), `/tarefas` (sem dados financeiros) e `/saude` (RF-09)."""

import logging

from fastapi import APIRouter

from assistente.adaptadores.api.dtos import ReprocessarDto, SaudeDto, TarefaDto
from assistente.adaptadores.api.rotas import PREFIXO, ContextoDep, IaDep, RepoDep
from assistente.aplicacao.classificar import reprocessar
from assistente.portas.fila import StatusTarefa

__all__ = ["router"]

_log = logging.getLogger("assistente.api")

router = APIRouter(prefix=PREFIXO)


@router.post(
    "/classificacao/reprocessar",
    status_code=202,
    response_model=ReprocessarDto,
    tags=["classificacao"],
    summary="Enfileira para a IA as transacoes sem categoria (e em revisao, se pedido)",
)
def reprocessar_classificacao(repo: RepoDep, incluir_revisao: bool = False) -> ReprocessarDto:
    with repo.transacao():
        enfileiradas = reprocessar(repo, repo.fila, incluir_revisao=incluir_revisao)
    return ReprocessarDto(enfileiradas=enfileiradas)


@router.get("/tarefas", response_model=list[TarefaDto], tags=["tarefas"], summary="Lista tarefas")
def listar_tarefas(repo: RepoDep, status: StatusTarefa | None = None) -> list[TarefaDto]:
    return [TarefaDto.de(t) for t in repo.fila.listar_tarefas(status)]


@router.get("/saude", response_model=SaudeDto, tags=["saude"], summary="Saude do banco e da IA")
def saude(contexto: ContextoDep, ia: IaDep) -> SaudeDto:
    # Sem RepoDep: banco indisponivel vira "erro" no corpo, nao 500.
    try:
        repo = contexto.abrir()
        try:
            pendentes = repo.fila.contar_tarefas(StatusTarefa.PENDENTE)
        finally:
            fechar = getattr(repo, "fechar", None)
            if callable(fechar):
                fechar()
        banco = "ok"
    except Exception as erro:
        _log.warning("saude: banco erro classe=%s", type(erro).__name__)
        pendentes, banco = 0, "erro"
    try:
        online = bool(ia.esta_online())
    except Exception as erro:
        _log.warning("saude: ia erro classe=%s", type(erro).__name__)
        online = False
    return SaudeDto(banco=banco, ia="online" if online else "offline", tarefas_pendentes=pendentes)
