"""Comando local `python -m assistente.acesso redefinir-admin` (spec, secao 7).

Banco ficticio em `tmp_path`; sem rede. O codigo vai so para o stdout, nunca para log;
ele vale 30 min e funciona em `POST /redefinicoes/usar`.
"""

import io
import logging
import re
from datetime import UTC, datetime, timedelta

import pytest
from apoio_acesso import BASE, V1, cliente_autenticado, criar_usuario, senhas_rapidas
from fastapi.testclient import TestClient

from assistente import acesso as cli
from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.conexao import aplicar_migracoes, conectar
from assistente.config import carregar_config

INICIO = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
_CODIGO = re.compile(r"^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$", re.MULTILINE)
NOVA = "senha-nova-do-dono-ficticia"


class RelogioFalso:
    def __init__(self) -> None:
        self.agora = INICIO

    def __call__(self) -> datetime:
        return self.agora


@pytest.fixture
def env(tmp_path):
    return {
        "ASSISTENTE_DB_PATH": str(tmp_path / "local.db"),
        "ASSISTENTE_SEGREDO": "segredo-de-teste",
    }


@pytest.fixture
def relogio():
    return RelogioFalso()


@pytest.fixture
def app(env, relogio):
    return criar_app(
        carregar_config(env), ia=ClassificadorFalso(), senhas=senhas_rapidas(), relogio=relogio
    )


def _rodar(env, relogio, *argv):
    saida, erro = io.StringIO(), io.StringIO()
    codigo = cli.main(["redefinir-admin", *argv], env=env, saida=saida, erro=erro, relogio=relogio)
    return codigo, saida.getvalue(), erro.getvalue()


def _codigos(env):
    conn = conectar(env["ASSISTENTE_DB_PATH"])
    try:
        aplicar_migracoes(conn)
        return AcessoSqlite(conn).codigos.listar("redefinicao")
    finally:
        conn.close()


def test_gera_codigo_de_30_min_que_funciona_na_api(app, env, relogio, caplog):
    caplog.set_level(logging.DEBUG)
    with cliente_autenticado(app) as dono:
        status, saida, erro = _rodar(env, relogio)
        assert status == 0, erro
        achados = _CODIGO.findall(saida)
        assert len(achados) == 1
        codigo = achados[0]
        assert codigo not in caplog.text
        (registro,) = _codigos(env)
        assert registro.usuario_alvo_id == 1
        assert registro.expira_em == INICIO + timedelta(minutes=30)

        with TestClient(app, base_url=BASE) as c:
            r = c.post(f"{V1}/redefinicoes/usar", json={"codigo": codigo, "nova_senha": NOVA})
            assert r.status_code == 204, r.text
            assert c.post(f"{V1}/sessao", json={"login": "dono", "senha": NOVA}).status_code == 204
        assert dono.get(f"{V1}/eu").status_code == 401  # sessoes antigas encerradas


def test_codigo_expira_em_30_min(app, env, relogio):
    with cliente_autenticado(app):
        _, saida, _ = _rodar(env, relogio)
        codigo = _CODIGO.findall(saida)[0]
        relogio.agora += timedelta(minutes=30, seconds=1)
        with TestClient(app, base_url=BASE) as c:
            r = c.post(f"{V1}/redefinicoes/usar", json={"codigo": codigo, "nova_senha": NOVA})
            assert r.status_code == 400


def test_novo_codigo_revoga_o_anterior(app, env, relogio):
    with cliente_autenticado(app):
        _rodar(env, relogio)
        _rodar(env, relogio)
    antigo, novo = _codigos(env)
    assert antigo.revogado_em is not None and novo.revogado_em is None


@pytest.mark.parametrize("host", ["0.0.0.0", "192.168.0.10", "maquina.tail1234.ts.net"])
def test_recusa_host_nao_local(app, env, relogio, host):
    with cliente_autenticado(app):
        pass
    status, saida, erro = _rodar({**env, "ASSISTENTE_HOST": host}, relogio)
    assert status == 2
    assert saida == "" and "recusado" in erro
    assert _codigos(env) == []


def test_varios_admins_exigem_login(app, env, relogio):
    with cliente_autenticado(app):
        criar_usuario(
            env["ASSISTENTE_DB_PATH"], "outro.admin", "senha-ficticia-outro", papel="admin"
        )
    status, saida, _ = _rodar(env, relogio)
    assert status == 3 and saida == ""
    status, saida, _ = _rodar(env, relogio, "--login", "OUTRO.ADMIN")
    assert status == 0
    (registro,) = _codigos(env)
    assert registro.usuario_alvo_id == 2


def test_login_de_membro_ou_inexistente_e_recusado(app, env, relogio):
    with cliente_autenticado(app):
        criar_usuario(env["ASSISTENTE_DB_PATH"], "membro.x", "senha-ficticia-membro")
    for login in ("membro.x", "ninguem"):
        status, saida, _ = _rodar(env, relogio, "--login", login)
        assert status == 3 and saida == ""
    assert _codigos(env) == []


def test_instalacao_nao_configurada_nao_tem_admin_ativo(env, relogio):
    status, saida, _ = _rodar(env, relogio)
    assert status == 3 and saida == ""
