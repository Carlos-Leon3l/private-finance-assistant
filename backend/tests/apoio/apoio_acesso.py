"""Apoio de acesso para os testes da API (Fase 3a). Somente dados ficticios.

- `SENHAS_RAPIDAS`: Argon2id com custo minimo (os testes nao medem o custo real; o
  adaptador com os parametros de producao e coberto em `tests/unit/seguranca`).
- `cliente_autenticado(app)`: `TestClient` ja com a sessao do primeiro admin (criado pela
  rota publica, como o dono faria no PC) e com `Origin` padrao do proprio host, como um
  navegador na mesma origem (sem ele, POST com cookie gera 403 `origem_ausente`).
- `criar_usuario(...)`: cria um membro/admin direto no banco (convites sao da #39).
"""

import functools
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from assistente.adaptadores.seguranca import GeradorSenhas
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.conexao import aplicar_migracoes, carregar_segredo, conectar
from assistente.adaptadores.sqlite.repositorios import BancoSqlite

BASE = "http://127.0.0.1"
V1 = "/api/v1"
LOGIN_ADMIN = "dono"
NOME_ADMIN = "Dono da casa"
SENHA_ADMIN = "senha-ficticia-do-dono"
# Conexao vinda do proprio PC (o primeiro admin exige loopback no Host E na conexao).
CLIENTE_LOCAL = ("127.0.0.1", 50000)


@functools.cache
def senhas_rapidas() -> GeradorSenhas:
    return GeradorSenhas(time_cost=1, memory_cost=8, parallelism=1)


def configurar_admin(cliente: TestClient, login: str = LOGIN_ADMIN) -> None:
    r = cliente.post(
        f"{V1}/acesso/primeiro-admin",
        json={"login": login, "nome": NOME_ADMIN, "senha": SENHA_ADMIN},
    )
    assert r.status_code == 204, r.text


def entrar(cliente: TestClient, login: str, senha: str) -> None:
    r = cliente.post(f"{V1}/sessao", json={"login": login, "senha": senha})
    assert r.status_code == 204, r.text


@contextmanager
def cliente_autenticado(
    app: FastAPI, base_url: str = BASE, **kwargs: object
) -> Iterator[TestClient]:
    """Cliente com a sessao do primeiro admin (o dono inicial, usuario 1)."""
    kwargs.setdefault("client", CLIENTE_LOCAL)
    with TestClient(app, base_url=base_url, headers={"origin": base_url}, **kwargs) as c:
        configurar_admin(c)
        yield c


@contextmanager
def cliente_de(app: FastAPI, login: str, senha: str, base_url: str = BASE) -> Iterator[TestClient]:
    """Outro cliente (outro navegador) com a sessao de `login`."""
    with TestClient(app, base_url=base_url, headers={"origin": base_url}) as c:
        entrar(c, login, senha)
        yield c


def criar_usuario(
    db_path: Path | str,
    login: str,
    senha: str,
    *,
    segredo: str = "segredo-de-teste",
    papel: str = "membro",
    nome: str | None = None,
) -> int:
    """Cria um usuario `ativo` com as 17 categorias padrao (como o convite fara na #39)."""
    conn = conectar(db_path)
    try:
        aplicar_migracoes(conn)
        acesso = AcessoSqlite(conn)
        usuario = acesso.usuarios.criar(
            login, nome or login.title(), papel, senhas_rapidas().gerar_hash(senha)
        )
        BancoSqlite(conn, carregar_segredo(db_path, segredo), usuario.id).categorias.semear_padrao()
        return usuario.id
    finally:
        conn.close()
