"""`/classificacao/reprocessar` (RF-07), `/tarefas` (sem dados financeiros), `/saude` (RF-09)
e `/perfis` (so os nomes dos perfis CSV)."""

import logging
from typing import Annotated

from fastapi import APIRouter, Query

from assistente.adaptadores.api.dtos import PerfisDto, ReprocessarDto, SaudeDto, TarefaDto
from assistente.adaptadores.api.rotas import (
    EXIGE_SESSAO,
    PREFIXO,
    ConfigDep,
    ContextoDep,
    IaDep,
    RepoDep,
    UsuarioAtualDep,
)
from assistente.adaptadores.leitores import listar_perfis
from assistente.aplicacao.classificar import reprocessar
from assistente.portas.fila import StatusTarefa

__all__ = ["router"]

_log = logging.getLogger("assistente.api")

router = APIRouter(prefix=PREFIXO, dependencies=EXIGE_SESSAO)

PADRAO_TIPO_TAREFA = r"^[a-z0-9_]{1,40}$"


@router.post(
    "/classificacao/reprocessar",
    status_code=202,
    response_model=ReprocessarDto,
    tags=["classificacao"],
    summary="Enfileira para a IA as transacoes sem categoria (e em revisao, se pedido)",
)
def reprocessar_classificacao(
    repo: RepoDep, config: ConfigDep, incluir_revisao: bool = False
) -> ReprocessarDto:
    with repo.transacao():
        enfileiradas = reprocessar(
            repo,
            repo.fila,
            incluir_revisao=incluir_revisao,
            tamanho_lote=config.ia_lote,
        )
    return ReprocessarDto(enfileiradas=enfileiradas)


@router.get("/tarefas", response_model=list[TarefaDto], tags=["tarefas"], summary="Lista tarefas")
def listar_tarefas(
    repo: RepoDep,
    status: StatusTarefa | None = None,
    tipo: Annotated[
        str | None,
        Query(pattern=PADRAO_TIPO_TAREFA, description="Filtra pelo tipo (ex.: coletar_mercado)"),
    ] = None,
) -> list[TarefaDto]:
    return [TarefaDto.de(t) for t in repo.fila.listar_tarefas(status, tipo)]


@router.get("/saude", response_model=SaudeDto, tags=["saude"], summary="Saude do banco e da IA")
def saude(contexto: ContextoDep, ia: IaDep, usuario: UsuarioAtualDep) -> SaudeDto:
    # Sem RepoDep: banco indisponivel vira "erro" no corpo, nao 500.
    try:
        repo = contexto.abrir(usuario.id)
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


@router.get(
    "/perfis",
    response_model=PerfisDto,
    tags=["perfis"],
    summary="Nomes dos perfis CSV disponiveis (sem conteudo nem caminho)",
)
def perfis(config: ConfigDep) -> PerfisDto:
    return PerfisDto(nomes=listar_perfis(config.perfis_dir))
