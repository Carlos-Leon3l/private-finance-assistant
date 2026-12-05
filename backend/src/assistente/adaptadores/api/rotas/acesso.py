"""Acesso (Fase 3a): primeiro admin, sessao (login/logout) e a propria conta (`/eu`).

RF-03, RF-05, RF-06 e RNF-01. Duas declaracoes de router:
- `publico`: as unicas rotas sem sessao desta area (`GET /acesso/estado`,
  `POST /acesso/primeiro-admin` e `POST /sessao`);
- `router`: todo o resto, com `EXIGE_SESSAO` (negar por padrao).

O limite de tentativas e checado ANTES de qualquer Argon2: durante o bloqueio a resposta
e 429 `muitas_tentativas` com `Retry-After`, sem custo de CPU. Nenhuma resposta ou log
contem login, senha, token ou hash.
"""

from fastapi import APIRouter, Request, Response

from assistente.adaptadores.api.dtos_acesso import (
    AtualizarEuEntrada,
    EstadoAcessoDto,
    LoginEntrada,
    PrimeiroAdminEntrada,
    TrocarSenhaEntrada,
    UsuarioAtualDto,
)
from assistente.adaptadores.api.erros import ErroApi, Problema
from assistente.adaptadores.api.rotas import (
    EXIGE_SESSAO,
    PREFIXO,
    ContextoApi,
    ContextoDep,
    UsuarioAtualDep,
    cookie_sessao,
    host_da_requisicao,
    host_https,
    token_do_cookie,
)
from assistente.aplicacao.acesso import (
    CredenciaisInvalidas,
    NaoAutenticado,
    SessaoAberta,
    atualizar_nome,
    configurar_primeiro_admin,
    entrar,
    esta_configurado,
    sair,
    sair_de_todos,
    trocar_senha,
)
from assistente.dominio.acesso import normalizar_login

__all__ = ["publico", "router"]

publico = APIRouter(prefix=PREFIXO, tags=["acesso"])
router = APIRouter(prefix=PREFIXO, tags=["acesso"], dependencies=EXIGE_SESSAO)

HOSTS_LOOPBACK = frozenset({"127.0.0.1", "localhost", "[::1]", "::1"})
IPS_LOOPBACK = frozenset({"127.0.0.1", "::1"})
# Cabecalhos de proxy: o `tailscale serve` conecta de 127.0.0.1, entao um aparelho da
# tailnet poderia forjar `Host: localhost`. Qualquer sinal de proxy recusa o primeiro admin.
CABECALHOS_PROXY = frozenset(
    {"x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "forwarded"}
)
PREFIXO_TAILSCALE = "tailscale-"


def _veio_por_proxy(request: Request) -> bool:
    return any(
        nome in CABECALHOS_PROXY or nome.startswith(PREFIXO_TAILSCALE)
        for nome in (k.lower() for k in request.headers.keys())
    )


_TAMANHO_CHAVE_LIMITE = 64
_P = {"model": Problema}


def _chave_limite(login: str) -> str:
    """Login normalizado e truncado: chave do limitador (nunca vai para log)."""
    return normalizar_login(login)[:_TAMANHO_CHAVE_LIMITE]


def _exigir_sem_bloqueio(contexto: ContextoApi, chave: str) -> None:
    espera = contexto.limitador.espera_login(chave)
    if espera is not None:
        raise ErroApi(
            429,
            "muitas_tentativas",
            "muitas tentativas; aguarde e tente de novo",
            headers={"Retry-After": str(espera)},
        )


def _resposta_com_sessao(request: Request, aberta: SessaoAberta) -> Response:
    resposta = Response(status_code=204)
    resposta.headers.append("set-cookie", cookie_sessao(aberta.token, segura=host_https(request)))
    return resposta


def _token_atual(request: Request) -> str:
    token = token_do_cookie(request)
    if token is None:  # a dependencia de sessao ja garantiu; defensivo
        raise NaoAutenticado
    return token


# ---------------------------------------------------------------------------- publicas


@publico.get(
    "/acesso/estado",
    response_model=EstadoAcessoDto,
    summary="Se a instalacao ja tem admin (publico)",
)
def estado(contexto: ContextoDep) -> EstadoAcessoDto:
    with contexto.abrir_acesso() as acesso:
        return EstadoAcessoDto(configurado=esta_configurado(acesso))


@publico.post(
    "/acesso/primeiro-admin",
    status_code=204,
    response_class=Response,
    responses={403: _P, 409: _P, 422: _P},
    summary="Configura o primeiro admin (so pelo proprio PC) e ja abre a sessao",
)
def primeiro_admin(
    dados: PrimeiroAdminEntrada, request: Request, contexto: ContextoDep
) -> Response:
    # `Host` de loopback E conexao vinda do proprio PC: com `ASSISTENTE_HOST=0.0.0.0` o
    # `Host` e escolhido pelo cliente, entao so ele nao basta. Atras do `tailscale serve`
    # a conexao e local, mas o `Host` e o nome `.ts.net` (recusado).
    cliente = request.client.host if request.client is not None else ""
    if (
        host_da_requisicao(request) not in HOSTS_LOOPBACK
        or cliente not in IPS_LOOPBACK
        or _veio_por_proxy(request)
    ):
        raise ErroApi(
            403, "primeiro_acesso_so_local", "o primeiro acesso so pode ser feito no proprio PC"
        )
    with contexto.abrir_acesso() as acesso:
        aberta = configurar_primeiro_admin(
            acesso,
            contexto.senhas,
            contexto.codigos,
            login=dados.login,
            nome=dados.nome,
            senha=dados.senha,
        )
    return _resposta_com_sessao(request, aberta)


@publico.post(
    "/sessao",
    status_code=204,
    response_class=Response,
    responses={401: _P, 429: _P},
    summary="Entra (login e senha) e abre a sessao em cookie HttpOnly",
)
def abrir_sessao(dados: LoginEntrada, request: Request, contexto: ContextoDep) -> Response:
    chave = _chave_limite(dados.login)
    _exigir_sem_bloqueio(contexto, chave)
    try:
        with contexto.abrir_acesso() as acesso:
            aberta = entrar(
                acesso,
                contexto.senhas,
                contexto.codigos,
                login=dados.login,
                senha=dados.senha,
                agora=contexto.agora(),
            )
    except CredenciaisInvalidas:
        contexto.limitador.falha_login(chave)
        raise
    contexto.limitador.sucesso_login(chave)
    return _resposta_com_sessao(request, aberta)


# --------------------------------------------------------------------------- com sessao


@router.delete(
    "/sessao",
    status_code=204,
    response_class=Response,
    responses={401: _P},
    summary="Sai (encerra a sessao atual)",
)
def encerrar_sessao(request: Request, contexto: ContextoDep) -> Response:
    token = _token_atual(request)
    with contexto.abrir_acesso() as acesso:
        sair(acesso, contexto.codigos.hash_token(token))
    resposta = Response(status_code=204)
    resposta.headers.append("set-cookie", cookie_sessao(None, segura=host_https(request)))
    return resposta


@router.get("/eu", response_model=UsuarioAtualDto, responses={401: _P}, summary="Usuario atual")
def eu(usuario: UsuarioAtualDep) -> UsuarioAtualDto:
    return UsuarioAtualDto.de(usuario)


@router.patch(
    "/eu",
    response_model=UsuarioAtualDto,
    responses={401: _P, 422: _P},
    summary="Altera o proprio nome",
)
def atualizar_eu(
    dados: AtualizarEuEntrada, usuario: UsuarioAtualDep, contexto: ContextoDep
) -> UsuarioAtualDto:
    with contexto.abrir_acesso() as acesso:
        return UsuarioAtualDto.de(atualizar_nome(acesso, usuario.id, dados.nome))


@router.post(
    "/eu/senha",
    status_code=204,
    response_class=Response,
    responses={400: _P, 401: _P, 422: _P, 429: _P},
    summary="Troca a propria senha (encerra as outras sessoes)",
)
def trocar_minha_senha(
    dados: TrocarSenhaEntrada,
    request: Request,
    usuario: UsuarioAtualDep,
    contexto: ContextoDep,
) -> Response:
    chave = _chave_limite(usuario.login)
    _exigir_sem_bloqueio(contexto, chave)
    token = _token_atual(request)
    with contexto.abrir_acesso() as acesso:
        trocar_senha(
            acesso,
            contexto.senhas,
            usuario_id=usuario.id,
            senha_atual=dados.senha_atual,
            nova_senha=dados.nova_senha,
            token_hash_atual=contexto.codigos.hash_token(token),
            ao_falhar=lambda _login: contexto.limitador.falha_login(chave),
        )
    return Response(status_code=204)


@router.post(
    "/eu/sair-de-todos",
    status_code=204,
    response_class=Response,
    responses={401: _P},
    summary="Encerra todas as sessoes do usuario, inclusive a atual",
)
def sair_de_todas(request: Request, usuario: UsuarioAtualDep, contexto: ContextoDep) -> Response:
    with contexto.abrir_acesso() as acesso:
        sair_de_todos(acesso, usuario.id)
    resposta = Response(status_code=204)
    resposta.headers.append("set-cookie", cookie_sessao(None, segura=host_https(request)))
    return resposta
