"""Fabrica da aplicacao FastAPI (`/api/v1`) - RF-09, RNF-01, RNF-05, RNF-07.

`criar_app(config, repo_factory=..., ia=...)` permite injetar outra fabrica de sessoes
(testes) e outro classificador (ex.: `ClassificadorFalso`). Sem `repo_factory`, a primeira
inicializacao abre o banco de `config.db_path`, aplica as migracoes, semeia as categorias
e carrega o segredo local; depois cada requisicao abre a sua propria conexao.

Acesso (Fase 3a): `senhas` (Argon2id), `limitador` (RF-06), `relogio` e `acesso_factory`
tambem sao injetaveis. Sem `acesso_factory`, usuarios/sessoes ficam no mesmo
`config.db_path` (migrado uma vez, mesmo com `repo_factory` injetada).
"""

import logging
import sqlite3
import threading
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI

from assistente.adaptadores.api.erros import registrar_tratadores
from assistente.adaptadores.api.limite import LimitadorTentativas
from assistente.adaptadores.api.log import MiddlewareBorda
from assistente.adaptadores.api.rotas import (
    COOKIE_SESSAO,
    PREFIXO,
    ContextoApi,
    FabricaAcesso,
    FabricaRepo,
    Relogio,
    acesso,
    categorias,
    consultas,
    frontend,
    importacoes,
    mercado,
    orcamentos,
    pessoas,
    sistema,
)
from assistente.adaptadores.ia.lmstudio import ClassificadorLMStudio
from assistente.adaptadores.seguranca import GeradorCodigosSeguros, GeradorSenhas
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.conexao import (
    agora_utc,
    aplicar_migracoes,
    carregar_segredo,
    conectar,
)
from assistente.adaptadores.sqlite.repositorios import BancoSqlite, abrir_banco_da_config
from assistente.aplicacao.acesso import UnidadeAcesso
from assistente.config import Config
from assistente.portas.ia import ClassificadorIA
from assistente.portas.repositorio import UnidadeDeTrabalho
from assistente.portas.senhas import GeradorCodigos, ServicoSenhas

__all__ = ["PREFIXO", "criar_app", "hosts_permitidos"]

_log = logging.getLogger("assistente.api")

_HOSTS_LOCAIS = ("127.0.0.1", "localhost", "::1", "[::1]")
_TODAS_INTERFACES = ("0.0.0.0", "::", "[::]")


def hosts_permitidos(config: Config) -> list[str]:
    """Hosts aceitos no cabecalho `Host`. Escutando em todas as interfaces (ex.: Docker),
    qualquer host e aceito - decisao explicita de quem configurou `ASSISTENTE_HOST`."""
    if config.host in _TODAS_INTERFACES:
        return ["*"]
    return list(dict.fromkeys([*_HOSTS_LOCAIS, config.host, *config.hosts_extras]))


def _preparar_sqlite(config: Config) -> Callable[[], FabricaRepo]:
    def preparar() -> FabricaRepo:
        inicial = abrir_banco_da_config(config)  # migracoes + seed (idempotentes)
        inicial.fechar()
        segredo = carregar_segredo(config.db_path, config.segredo)

        def fabrica(usuario_id: int) -> UnidadeDeTrabalho:
            return BancoSqlite(conectar(config.db_path), segredo, usuario_id)

        return fabrica

    return preparar


class _AcessoComConexao(AcessoSqlite):
    """`AcessoSqlite` dono da propria conexao (fechada ao fim da requisicao)."""

    def __init__(self, conn: sqlite3.Connection, relogio: Relogio) -> None:
        super().__init__(conn, relogio)
        self._conn = conn

    def fechar(self) -> None:
        self._conn.close()


def _acesso_sqlite(config: Config, relogio: Relogio) -> FabricaAcesso:
    trava = threading.Lock()
    migrado = False

    def fabrica() -> UnidadeAcesso:
        nonlocal migrado
        conn = conectar(config.db_path)
        try:
            if not migrado:
                with trava:
                    if not migrado:
                        aplicar_migracoes(conn)
                        migrado = True
            return _AcessoComConexao(conn, relogio)
        except BaseException:
            conn.close()
            raise

    return fabrica


def criar_app(
    config: Config,
    *,
    repo_factory: FabricaRepo | None = None,
    ia: ClassificadorIA | None = None,
    senhas: ServicoSenhas | None = None,
    codigos: GeradorCodigos | None = None,
    limitador: LimitadorTentativas | None = None,
    relogio: Relogio | None = None,
    acesso_factory: FabricaAcesso | None = None,
) -> FastAPI:
    if config.host in _TODAS_INTERFACES:
        _log.warning(
            "api: escutando em todas as interfaces (ASSISTENTE_HOST); qualquer Host e aceito."
            " Para acessar de outros aparelhos, prefira o Tailscale (tailscale serve +"
            " ASSISTENTE_HOSTS_EXTRAS) com a API em 127.0.0.1"
        )
    relogio = relogio or agora_utc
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
        fabrica_acesso=acesso_factory or _acesso_sqlite(config, relogio),
        senhas=senhas or GeradorSenhas(time_cost=config.argon2_tempo),
        codigos=codigos or GeradorCodigosSeguros(),
        limitador=limitador or LimitadorTentativas(),
        relogio=relogio,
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
    app.include_router(acesso.publico)  # as unicas rotas sem sessao (RF-09)
    app.include_router(pessoas.publico)  # aceitar convite e usar redefinicao
    protegidos = (acesso, pessoas, importacoes, consultas, categorias, orcamentos, sistema, mercado)
    for modulo in protegidos:  # todos com `EXIGE_SESSAO` no proprio APIRouter
        app.include_router(modulo.router)
    frontend.registrar(app, config.frontend_dir)  # por ultimo: so pega o que sobrou
    app.add_middleware(
        MiddlewareBorda, hosts_permitidos=hosts_permitidos(config), cookie_sessao=COOKIE_SESSAO
    )
    return app
