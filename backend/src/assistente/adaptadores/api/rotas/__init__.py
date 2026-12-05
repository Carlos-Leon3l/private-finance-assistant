"""Rotas da API e as dependencias compartilhadas: sessao do usuario, banco com o escopo
dele, IA e config.

Negar por padrao (RF-09): todo `APIRouter` com rotas protegidas e declarado com
`dependencies=EXIGE_SESSAO`. So as rotas publicas da spec ficam em routers sem ela
(`rotas/acesso.py`, `publico`). `RepoDep` sempre abre o banco com o escopo do usuario da
sessao: nao existe repositorio sem usuario.
"""

import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import datetime
from typing import Annotated, Any

from fastapi import Depends, Request

from assistente.adaptadores.api.erros import ErroApi
from assistente.adaptadores.api.limite import LimitadorTentativas
from assistente.aplicacao.acesso import (
    EXPIRACAO_SESSAO,
    INTERVALO_LIMPEZA,
    ErroAcesso,
    NaoAutenticado,
    UnidadeAcesso,
    UsuarioAtual,
    autenticar,
    limpar_sessoes_expiradas,
)
from assistente.config import Config
from assistente.portas.ia import ClassificadorIA
from assistente.portas.repositorio import UnidadeDeTrabalho
from assistente.portas.senhas import GeradorCodigos, ServicoSenhas

__all__ = [
    "COOKIE_SESSAO",
    "EXIGE_SESSAO",
    "PREFIXO",
    "AdminDep",
    "ConfigDep",
    "ContextoApi",
    "ContextoDep",
    "FabricaAcesso",
    "FabricaRepo",
    "IaDep",
    "RepoDep",
    "UsuarioAtualDep",
    "cookie_sessao",
    "host_da_requisicao",
    "host_https",
    "obter_config",
    "obter_contexto",
    "obter_ia",
    "obter_repo",
    "obter_usuario_atual",
    "token_do_cookie",
]

PREFIXO = "/api/v1"
COOKIE_SESSAO = "assistente_sessao"
MAX_AGE_SESSAO = int(EXPIRACAO_SESSAO.total_seconds())  # 1728000 (20 dias)
_TAMANHO_MAXIMO_TOKEN = 128
# Chave em `scope["state"]`: o middleware de borda anexa este Set-Cookie a resposta
# (reemissao com Max-Age renovado, ou remocao de um cookie de sessao invalido).
ESTADO_COOKIE = "assistente_set_cookie"

# Fabrica de unidades de trabalho com o escopo de um usuario (recebe o `usuario_id`).
FabricaRepo = Callable[[int], UnidadeDeTrabalho]
# Fabrica de unidades de acesso (usuarios/sessoes/codigos), cada uma com conexao propria.
FabricaAcesso = Callable[[], UnidadeAcesso]
Relogio = Callable[[], datetime]


@dataclass
class ContextoApi:
    """Estado da aplicacao: config, fabricas de banco, IA, senhas e limite de tentativas.

    `preparar` roda uma unica vez (migracoes/seed na inicializacao) antes da primeira
    sessao; e idempotente e seguro entre threads.
    """

    config: Config
    fabrica: FabricaRepo | None
    ia: ClassificadorIA
    fabrica_acesso: FabricaAcesso
    senhas: ServicoSenhas
    codigos: GeradorCodigos
    limitador: LimitadorTentativas
    relogio: Relogio
    preparar: Callable[[], FabricaRepo] | None = None
    _trava: threading.Lock = field(default_factory=threading.Lock, repr=False)
    _ultima_limpeza: datetime | None = field(default=None, repr=False)

    def inicializar(self) -> None:
        if self.fabrica is not None:
            return
        with self._trava:
            if self.fabrica is None and self.preparar is not None:
                self.fabrica = self.preparar()

    def abrir(self, usuario_id: int) -> UnidadeDeTrabalho:
        """Nova unidade de trabalho com o escopo de `usuario_id` (uma conexao nova)."""
        self.inicializar()
        if self.fabrica is None:
            raise RuntimeError("banco nao configurado")
        return self.fabrica(usuario_id)

    @contextmanager
    def abrir_acesso(self) -> Iterator[UnidadeAcesso]:
        """Unidade de acesso com conexao propria, sempre fechada no fim."""
        self.inicializar()
        acesso = self.fabrica_acesso()
        try:
            yield acesso
        finally:
            _fechar(acesso)

    def agora(self) -> datetime:
        return self.relogio()

    def talvez_limpar_sessoes(self, acesso: UnidadeAcesso, agora: datetime) -> None:
        """Limpeza preguicosa das sessoes expiradas, no maximo uma vez por intervalo."""
        with self._trava:
            ultima = self._ultima_limpeza
            if ultima is not None and agora - ultima < INTERVALO_LIMPEZA:
                return
            self._ultima_limpeza = agora
        limpar_sessoes_expiradas(acesso, agora)


def _fechar(recurso: Any) -> None:
    fechar = getattr(recurso, "fechar", None)
    if callable(fechar):
        fechar()


def obter_contexto(request: Request) -> ContextoApi:
    return request.app.state.contexto


# ------------------------------------------------------------------- sessao (cookie)


def host_da_requisicao(request: Request) -> str:
    """`Host` sem porta, em minusculas (o middleware de borda ja validou a allowlist)."""
    valor = (request.headers.get("host") or "").strip().lower()
    if valor.startswith("["):
        return valor.split("]", 1)[0] + "]"
    return valor.rsplit(":", 1)[0] if valor.count(":") == 1 else valor


def host_https(request: Request) -> bool:
    """Host `.ts.net` (Tailscale serve) e HTTPS: o cookie sai com `Secure`."""
    return host_da_requisicao(request).endswith(".ts.net")


def cookie_sessao(token: str | None, *, segura: bool) -> str:
    """Valor do `Set-Cookie` da sessao. `token=None` remove o cookie (Max-Age=0)."""
    valor, idade = (token, MAX_AGE_SESSAO) if token is not None else ("", 0)
    partes = [f"{COOKIE_SESSAO}={valor}", f"Max-Age={idade}", "Path=/", "HttpOnly"]
    partes.append("SameSite=Strict")
    if segura:
        partes.append("Secure")
    return "; ".join(partes)


def token_do_cookie(request: Request) -> str | None:
    token = request.cookies.get(COOKIE_SESSAO)
    if not token or len(token) > _TAMANHO_MAXIMO_TOKEN:
        return None
    return token


def _agendar_cookie(request: Request, valor: str) -> None:
    request.scope.setdefault("state", {})[ESTADO_COOKIE] = valor


def obter_usuario_atual(request: Request) -> UsuarioAtual:
    """Le o cookie, busca a sessao pelo hash, verifica expiracao e `estado = 'ativo'`.

    Sem cookie ou sessao invalida -> 401 `nao_autenticado`; expirada -> 401
    `sessao_expirada` (a linha e apagada). Um cookie recusado e removido na resposta.
    """
    contexto = obter_contexto(request)
    token = token_do_cookie(request)
    if token is None:
        if request.cookies.get(COOKIE_SESSAO) is not None:
            _agendar_cookie(request, cookie_sessao(None, segura=host_https(request)))
        raise NaoAutenticado
    agora = contexto.agora()
    try:
        with contexto.abrir_acesso() as acesso:
            resultado = autenticar(acesso, contexto.codigos.hash_token(token), agora)
            contexto.talvez_limpar_sessoes(acesso, agora)
    except ErroAcesso:
        _agendar_cookie(request, cookie_sessao(None, segura=host_https(request)))
        raise
    if resultado.renovada:
        _agendar_cookie(request, cookie_sessao(token, segura=host_https(request)))
    return resultado.usuario


UsuarioAtualDep = Annotated[UsuarioAtual, Depends(obter_usuario_atual)]
# Para `APIRouter(..., dependencies=EXIGE_SESSAO)`: negar por padrao.
EXIGE_SESSAO = [Depends(obter_usuario_atual)]


def obter_admin(usuario: UsuarioAtualDep) -> UsuarioAtual:
    if not usuario.admin:
        raise ErroApi(403, "so_admin", "so o admin pode fazer isso")
    return usuario


AdminDep = Annotated[UsuarioAtual, Depends(obter_admin)]


# ------------------------------------------------------------------ banco por requisicao


def obter_repo(request: Request, usuario: UsuarioAtualDep) -> Iterator[UnidadeDeTrabalho]:
    """Uma conexao por requisicao, com o escopo do usuario da sessao, sempre fechada."""
    repo = obter_contexto(request).abrir(usuario.id)
    try:
        yield repo
    finally:
        _fechar(repo)


def obter_config(request: Request) -> Config:
    return obter_contexto(request).config


def obter_ia(request: Request) -> ClassificadorIA:
    return obter_contexto(request).ia


RepoDep = Annotated[UnidadeDeTrabalho, Depends(obter_repo)]
ConfigDep = Annotated[Config, Depends(obter_config)]
ContextoDep = Annotated[ContextoApi, Depends(obter_contexto)]
IaDep = Annotated[ClassificadorIA, Depends(obter_ia)]
