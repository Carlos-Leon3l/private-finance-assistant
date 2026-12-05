"""Fabrica da aplicacao FastAPI (`/api/v1`) - RF-09, RNF-01, RNF-05, RNF-07.

`criar_app(config, repo_factory=..., ia=...)` permite injetar outra fabrica de sessoes
(testes) e outro classificador (ex.: `ClassificadorFalso`). Sem `repo_factory`, a primeira
inicializacao abre o banco de `config.db_path`, aplica as migracoes, semeia as categorias
e carrega o segredo local; depois cada requisicao abre a sua propria conexao.
"""

from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI

from assistente.adaptadores.api.erros import registrar_tratadores
from assistente.adaptadores.api.log import MiddlewareBorda
from assistente.adaptadores.api.rotas import (
    PREFIXO,
    ContextoApi,
    FabricaRepo,
    categorias,
    consultas,
    frontend,
    importacoes,
    mercado,
    orcamentos,
    sistema,
)
from assistente.adaptadores.ia.lmstudio import ClassificadorLMStudio
from assistente.adaptadores.sqlite.conexao import carregar_segredo, conectar
from assistente.adaptadores.sqlite.repositorios import BancoSqlite, abrir_banco_da_config
from assistente.config import Config
from assistente.portas.ia import ClassificadorIA
from assistente.portas.repositorio import UnidadeDeTrabalho

__all__ = ["PREFIXO", "criar_app", "hosts_permitidos"]

_HOSTS_LOCAIS = ("127.0.0.1", "localhost", "::1", "[::1]")
_TODAS_INTERFACES = ("0.0.0.0", "::", "[::]")


def hosts_permitidos(config: Config) -> list[str]:
    """Hosts aceitos no cabecalho `Host`. Escutando em todas as interfaces (ex.: Docker),
    qualquer host e aceito - decisao explicita de quem configurou `ASSISTENTE_HOST`."""
    if config.host in _TODAS_INTERFACES:
        return ["*"]
    return [*_HOSTS_LOCAIS, config.host]


def _preparar_sqlite(config: Config) -> Callable[[], FabricaRepo]:
    def preparar() -> FabricaRepo:
        inicial = abrir_banco_da_config(config)  # migracoes + seed (idempotentes)
        inicial.fechar()
        segredo = carregar_segredo(config.db_path, config.segredo)

        def fabrica(usuario_id: int) -> UnidadeDeTrabalho:
            return BancoSqlite(conectar(config.db_path), segredo, usuario_id)

        return fabrica

    return preparar


def criar_app(
    config: Config,
    *,
    repo_factory: FabricaRepo | None = None,
    ia: ClassificadorIA | None = None,
) -> FastAPI:
    ia_propria: ClassificadorLMStudio | None = None
    if ia is None:
        ia_propria = ClassificadorLMStudio(
            config.ia_url, config.ia_modelo, chave=config.ia_chave, prefill=config.ia_prefill
        )
        ia = ia_propria
    contexto = ContextoApi(
        config=config,
        fabrica=repo_factory,
        ia=ia,
        preparar=None if repo_factory is not None else _preparar_sqlite(config),
    )

    @asynccontextmanager
    async def ciclo_de_vida(_: FastAPI) -> AsyncIterator[None]:
        contexto.inicializar()  # migracoes na subida
        try:
            yield
        finally:
            if ia_propria is not None:
                ia_propria.close()

    app = FastAPI(
        title="Assistente financeiro local",
        version="1.0.0",
        description="API local (127.0.0.1) do assistente financeiro. Valores em centavos.",
        lifespan=ciclo_de_vida,
    )
    app.state.contexto = contexto
    registrar_tratadores(app)
    for modulo in (importacoes, consultas, categorias, orcamentos, sistema, mercado):
        app.include_router(modulo.router)
    frontend.registrar(app, config.frontend_dir)  # por ultimo: so pega o que sobrou
    app.add_middleware(MiddlewareBorda, hosts_permitidos=hosts_permitidos(config))
    return app
