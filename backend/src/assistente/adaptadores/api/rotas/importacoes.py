"""`/importacoes`: upload de extrato (RF-01, RF-02, RNF-05), listagem e desfazer (RF-10).

Seguranca do upload (RNF-05): so `.ofx`/`.csv` (415), no maximo 5 MB (413) lido em blocos
sem carregar mais que o limite, e o nome do arquivo serve SO para ver a extensao: nunca e
usado como caminho, gravado nem registrado em log.
"""

from typing import Annotated

from fastapi import APIRouter, File, Form, Response, UploadFile

from assistente.adaptadores.api.dtos import ImportacaoDto, ResumoImportacaoDto
from assistente.adaptadores.api.erros import ErroApi, Problema
from assistente.adaptadores.api.log import LIMITE_UPLOAD
from assistente.adaptadores.api.rotas import EXIGE_SESSAO, PREFIXO, ConfigDep, RepoDep
from assistente.adaptadores.leitores import carregar_perfil, leitores_extrato
from assistente.aplicacao.importar_extrato import importar_extrato
from assistente.aplicacao.resumo import desfazer_importacao

__all__ = ["router"]

router = APIRouter(prefix=PREFIXO, tags=["importacoes"], dependencies=EXIGE_SESSAO)

_EXTENSOES = ("ofx", "csv")
_BLOCO = 64 * 1024
TAMANHO_MAXIMO_APELIDO = 64
TAMANHO_MAXIMO_PERFIL = 64


def _extensao(nome: str | None) -> str:
    base = (nome or "").replace("\\", "/").rsplit("/", 1)[-1]
    _, ponto, ext = base.rpartition(".")
    ext = ext.strip().lower()
    if not ponto or ext not in _EXTENSOES:
        raise ErroApi(415, "tipo_nao_suportado", "envie um arquivo .ofx ou .csv")
    return ext


def _ler_limitado(arquivo: UploadFile) -> bytes:
    partes: list[bytes] = []
    total = 0
    while bloco := arquivo.file.read(_BLOCO):
        total += len(bloco)
        if total > LIMITE_UPLOAD:
            raise ErroApi(413, "arquivo_grande_demais", "o arquivo excede 5 MB")
        partes.append(bloco)
    return b"".join(partes)


@router.post(
    "/importacoes",
    status_code=201,
    response_model=ResumoImportacaoDto,
    responses={
        409: {"model": Problema},
        413: {"model": Problema},
        415: {"model": Problema},
        422: {"model": Problema},
    },
    summary="Importa um extrato OFX ou CSV",
)
def importar(
    repo: RepoDep,
    config: ConfigDep,
    arquivo: Annotated[UploadFile, File(description="extrato .ofx ou .csv (max. 5 MB)")],
    perfil: Annotated[
        str | None,
        Form(
            max_length=TAMANHO_MAXIMO_PERFIL, description="nome do perfil CSV (obrigatorio p/ CSV)"
        ),
    ] = None,
    conta_apelido: Annotated[
        str | None,
        Form(
            max_length=TAMANHO_MAXIMO_APELIDO, description="apelido da conta (obrigatorio p/ CSV)"
        ),
    ] = None,
) -> ResumoImportacaoDto:
    formato = _extensao(arquivo.filename)
    conteudo = _ler_limitado(arquivo)
    if not conteudo.strip():
        raise ErroApi(422, "arquivo_vazio", "arquivo vazio")

    apelido = (conta_apelido or "").strip() or None
    perfil_csv = None
    if formato == "csv":
        nome_perfil = (perfil or "").strip()
        if not nome_perfil or apelido is None:
            raise ErroApi(422, "importacao_invalida", "CSV exige perfil e conta_apelido")
        perfil_csv = carregar_perfil(nome_perfil, config.perfis_dir)

    resumo = importar_extrato(
        repo,
        repo.fila,
        conteudo,
        formato,
        leitores_extrato(perfil_csv),
        apelido,
        tamanho_lote=config.ia_lote,
    )
    return ResumoImportacaoDto.de(resumo)


@router.get("/importacoes", response_model=list[ImportacaoDto], summary="Lista as importacoes")
def listar(repo: RepoDep) -> list[ImportacaoDto]:
    return [ImportacaoDto.de(i) for i in repo.importacoes.listar_importacoes()]


@router.delete(
    "/importacoes/{importacao_id}",
    status_code=204,
    response_class=Response,
    responses={404: {"model": Problema}},
    summary="Desfaz uma importacao",
)
def desfazer(importacao_id: int, repo: RepoDep) -> Response:
    with repo.transacao():
        desfazer_importacao(repo, importacao_id)
    return Response(status_code=204)
