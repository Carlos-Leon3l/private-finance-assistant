"""Pessoas, convites e redefinicao de senha (RF-07, RF-08).

Duas declaracoes de router:
- `router` (`EXIGE_SESSAO`, negar por padrao): tudo o que e do admin (`AdminDep`; membro
  recebe 403 `so_admin`): `/convites*`, `/usuarios*`;
- `publico`: as duas rotas sem sessao desta area (`POST /convites/aceitar` e
  `POST /redefinicoes/usar`).

Os codigos de uso unico so aparecem na resposta que os gera (uma vez). O link leva o
codigo no fragmento (`#`), que o navegador nao envia ao servidor nem aparece em log.
Falhas de codigo contam no limite global de codigos (RF-06) e, durante o bloqueio, a
resposta e 429 sem executar Argon2.
"""

from fastapi import APIRouter, Request, Response

from assistente.adaptadores.api.dtos_acesso import (
    AceitarConviteEntrada,
    AlterarPessoaEntrada,
    CodigoCriadoDto,
    ConviteDto,
    PessoaDto,
    UsarRedefinicaoEntrada,
)
from assistente.adaptadores.api.erros import ErroApi, Problema
from assistente.adaptadores.api.rotas import (
    EXIGE_SESSAO,
    PREFIXO,
    AdminDep,
    ContextoApi,
    ContextoDep,
    cookie_sessao,
    host_https,
)
from assistente.aplicacao.acesso import (
    CodigoGerado,
    CodigoInvalido,
    aceitar_convite,
    alterar_pessoa,
    convidar,
    gerar_redefinicao,
    listar_convites,
    listar_pessoas,
    revogar_convite,
    usar_redefinicao,
)

__all__ = ["publico", "router"]

router = APIRouter(prefix=PREFIXO, tags=["pessoas"], dependencies=EXIGE_SESSAO)
publico = APIRouter(prefix=PREFIXO, tags=["pessoas"])

_P = {"model": Problema}
CAMINHO_CONVITE = "/convite"
CAMINHO_REDEFINIR = "/redefinir"


def _origem(request: Request) -> str:
    """Origem da requisicao para montar o link. O `Origin` (quando presente) ja foi
    conferido pelo middleware de borda; sem ele, usa o `Host` (tambem ja validado)."""
    origem = request.headers.get("origin")
    if origem:
        return origem.rstrip("/")
    esquema = "https" if host_https(request) else request.url.scheme
    return f"{esquema}://{request.headers.get('host', '127.0.0.1')}"


def _criado(request: Request, gerado: CodigoGerado, caminho: str) -> CodigoCriadoDto:
    return CodigoCriadoDto(
        id=gerado.id,
        codigo=gerado.codigo,
        link=f"{_origem(request)}{caminho}#{gerado.codigo}",
        expira_em=gerado.expira_em,
    )


def _exigir_codigos_sem_bloqueio(contexto: ContextoApi) -> None:
    espera = contexto.limitador.espera_codigos()
    if espera is not None:
        raise ErroApi(
            429,
            "muitas_tentativas",
            "muitas tentativas; aguarde e tente de novo",
            headers={"Retry-After": str(espera)},
        )


# ------------------------------------------------------------------- convites (admin)


@router.post(
    "/convites",
    status_code=201,
    response_model=CodigoCriadoDto,
    responses={401: _P, 403: _P},
    summary="Gera um convite de uso unico (24 h); o codigo so aparece nesta resposta",
)
def criar_convite(request: Request, admin: AdminDep, contexto: ContextoDep) -> CodigoCriadoDto:
    with contexto.abrir_acesso() as acesso:
        gerado = convidar(acesso, contexto.codigos, admin_id=admin.id, agora=contexto.agora())
    return _criado(request, gerado, CAMINHO_CONVITE)


@router.get(
    "/convites",
    response_model=list[ConviteDto],
    responses={401: _P, 403: _P},
    summary="Convites pendentes (sem o codigo)",
)
def convites(_admin: AdminDep, contexto: ContextoDep) -> list[ConviteDto]:
    with contexto.abrir_acesso() as acesso:
        return [ConviteDto.de(c) for c in listar_convites(acesso, contexto.agora())]


@router.delete(
    "/convites/{convite_id}",
    status_code=204,
    response_class=Response,
    responses={401: _P, 403: _P, 404: _P},
    summary="Revoga um convite pendente",
)
def revogar(convite_id: int, _admin: AdminDep, contexto: ContextoDep) -> Response:
    with contexto.abrir_acesso() as acesso:
        revogar_convite(acesso, convite_id)
    return Response(status_code=204)


# -------------------------------------------------------------------- pessoas (admin)


@router.get(
    "/usuarios",
    response_model=list[PessoaDto],
    responses={401: _P, 403: _P},
    summary="Pessoas da casa, com o dia do ultimo acesso",
)
def usuarios(_admin: AdminDep, contexto: ContextoDep) -> list[PessoaDto]:
    with contexto.abrir_acesso() as acesso:
        return [PessoaDto.de(p) for p in listar_pessoas(acesso)]


@router.patch(
    "/usuarios/{usuario_id}",
    response_model=PessoaDto,
    responses={401: _P, 403: _P, 404: _P, 409: _P},
    summary="Muda papel e/ou estado (desativar encerra as sessoes da pessoa)",
)
def alterar_usuario(
    usuario_id: int, dados: AlterarPessoaEntrada, _admin: AdminDep, contexto: ContextoDep
) -> PessoaDto:
    with contexto.abrir_acesso() as acesso:
        pessoa = alterar_pessoa(acesso, usuario_id, papel=dados.papel, estado=dados.estado)
    return PessoaDto.de(pessoa)


@router.post(
    "/usuarios/{usuario_id}/redefinicao",
    status_code=201,
    response_model=CodigoCriadoDto,
    responses={401: _P, 403: _P, 404: _P},
    summary="Gera um codigo de redefinicao de senha (30 min); revoga os anteriores",
)
def criar_redefinicao(
    usuario_id: int, request: Request, admin: AdminDep, contexto: ContextoDep
) -> CodigoCriadoDto:
    with contexto.abrir_acesso() as acesso:
        gerado = gerar_redefinicao(
            acesso,
            contexto.codigos,
            admin_id=admin.id,
            usuario_id=usuario_id,
            agora=contexto.agora(),
        )
    return _criado(request, gerado, CAMINHO_REDEFINIR)


# ---------------------------------------------------------------------------- publicas


@publico.post(
    "/convites/aceitar",
    status_code=204,
    response_class=Response,
    responses={400: _P, 409: _P, 422: _P, 429: _P},
    summary="Aceita um convite: cria a conta, as categorias padrao e ja abre a sessao",
)
def aceitar(dados: AceitarConviteEntrada, request: Request, contexto: ContextoDep) -> Response:
    _exigir_codigos_sem_bloqueio(contexto)
    try:
        with contexto.abrir_acesso() as acesso:
            aberta = aceitar_convite(
                acesso,
                contexto.senhas,
                contexto.codigos,
                codigo=dados.codigo,
                login=dados.login,
                nome=dados.nome,
                senha=dados.senha,
            )
    except CodigoInvalido:
        contexto.limitador.falha_codigo()
        raise
    resposta = Response(status_code=204)
    resposta.headers.append("set-cookie", cookie_sessao(aberta.token, segura=host_https(request)))
    return resposta


@publico.post(
    "/redefinicoes/usar",
    status_code=204,
    response_class=Response,
    responses={400: _P, 422: _P, 429: _P},
    summary="Usa um codigo de redefinicao: grava a nova senha e encerra todas as sessoes",
)
def usar_codigo_redefinicao(dados: UsarRedefinicaoEntrada, contexto: ContextoDep) -> Response:
    _exigir_codigos_sem_bloqueio(contexto)
    try:
        with contexto.abrir_acesso() as acesso:
            usar_redefinicao(
                acesso, contexto.senhas, codigo=dados.codigo, nova_senha=dados.nova_senha
            )
    except CodigoInvalido:
        contexto.limitador.falha_codigo()
        raise
    return Response(status_code=204)
