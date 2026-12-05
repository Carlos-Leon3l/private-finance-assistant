"""Rotas da API e as dependencias compartilhadas (sessao de banco por requisicao, IA, config)."""

import threading
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from typing import Annotated

from fastapi import Depends, Request

from assistente.config import Config
from assistente.portas.acesso import USUARIO_INICIAL
from assistente.portas.ia import ClassificadorIA
from assistente.portas.repositorio import UnidadeDeTrabalho

__all__ = [
    "PREFIXO",
    "USUARIO_PROVISORIO",
    "ConfigDep",
    "ContextoDep",
    "ContextoApi",
    "IaDep",
    "RepoDep",
    "obter_config",
    "obter_contexto",
    "obter_ia",
    "obter_repo",
]

PREFIXO = "/api/v1"

# Fabrica de unidades de trabalho com o escopo de um usuario (recebe o `usuario_id`).
FabricaRepo = Callable[[int], UnidadeDeTrabalho]

# TODO(#38): trocar pelo usuario da sessao (`UsuarioAtualDep`). Ate la a API inteira
# opera como o usuario 1 (dono provisorio criado pela 0007): o app segue como hoje.
USUARIO_PROVISORIO = USUARIO_INICIAL


@dataclass
class ContextoApi:
    """Estado da aplicacao: config, fabrica de sessoes de banco e classificador de IA.

    `preparar` roda uma unica vez (migracoes/seed na inicializacao) antes da primeira
    sessao; e idempotente e seguro entre threads.
    """

    config: Config
    fabrica: FabricaRepo | None
    ia: ClassificadorIA
    preparar: Callable[[], FabricaRepo] | None = None
    _trava: threading.Lock = field(default_factory=threading.Lock, repr=False)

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


def obter_contexto(request: Request) -> ContextoApi:
    return request.app.state.contexto


def obter_repo(request: Request) -> Iterator[UnidadeDeTrabalho]:
    """Uma conexao por requisicao, sempre fechada no fim."""
    repo = obter_contexto(request).abrir(USUARIO_PROVISORIO)  # TODO(#38): usuario da sessao
    try:
        yield repo
    finally:
        fechar = getattr(repo, "fechar", None)
        if callable(fechar):
            fechar()


def obter_config(request: Request) -> Config:
    return obter_contexto(request).config


def obter_ia(request: Request) -> ClassificadorIA:
    return obter_contexto(request).ia


RepoDep = Annotated[UnidadeDeTrabalho, Depends(obter_repo)]
ConfigDep = Annotated[Config, Depends(obter_config)]
ContextoDep = Annotated[ContextoApi, Depends(obter_contexto)]
IaDep = Annotated[ClassificadorIA, Depends(obter_ia)]
