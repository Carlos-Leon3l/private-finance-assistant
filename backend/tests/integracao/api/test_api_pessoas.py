"""Gestao de pessoas e redefinicao de senha pela API (RF-08). Dados ficticios em `tmp_path`.

- So admin em `/usuarios*` (membro: 403 `so_admin`; id inexistente: 404).
- Sempre um admin ativo: rebaixar/desativar o unico admin -> 409 `ultimo_admin`, nada muda.
- Desativar e redefinir encerram as sessoes da pessoa.
- Redefinicao: 30 min, a nova revoga as anteriores, uso unico.
"""

import sqlite3
from datetime import UTC, datetime, timedelta

import pytest
from apoio_acesso import (
    LOGIN_ADMIN,
    SENHA_ADMIN,
    cliente_autenticado,
    cliente_de,
    criar_usuario,
    senhas_rapidas,
)
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

INICIO = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
LOGIN_M = "membro.m"
SENHA_M = "senha-ficticia-do-m"
NOVA_SENHA = "senha-nova-ficticia"


class RelogioFalso:
    def __init__(self, inicio: datetime = INICIO) -> None:
        self.agora = inicio

    def __call__(self) -> datetime:
        return self.agora

    def avancar(self, **delta: float) -> None:
        self.agora += timedelta(**delta)


@pytest.fixture
def relogio():
    return RelogioFalso()


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "pessoas.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
        }
    )


@pytest.fixture
def app(config, relogio):
    return criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas(), relogio=relogio)


@pytest.fixture
def casa(app, config):
    """Dono (admin, usuario 1) e um membro, cada um com a propria sessao."""
    with cliente_autenticado(app) as dono:
        id_m = criar_usuario(config.db_path, LOGIN_M, SENHA_M)
        with cliente_de(app, LOGIN_M, SENHA_M) as membro:
            yield dono, membro, id_m


def _anonimo(app):
    return TestClient(app, base_url=BASE, headers={"origin": BASE})


def _usuarios(config):
    conn = sqlite3.connect(config.db_path)
    try:
        return conn.execute("SELECT id, papel, estado FROM usuarios ORDER BY id").fetchall()
    finally:
        conn.close()


def _redefinicao(dono, usuario_id: int) -> dict:
    r = dono.post(f"{V1}/usuarios/{usuario_id}/redefinicao")
    assert r.status_code == 201, r.text
    return r.json()


def _usar(cliente, codigo: str, senha: str = NOVA_SENHA):
    return cliente.post(f"{V1}/redefinicoes/usar", json={"codigo": codigo, "nova_senha": senha})


def _login(cliente, login: str, senha: str):
    return cliente.post(f"{V1}/sessao", json={"login": login, "senha": senha})


# --------------------------------------------------------------------------- listar


def test_lista_pessoas_com_ultimo_acesso(casa):
    dono, _membro, id_m = casa
    pessoas = dono.get(f"{V1}/usuarios").json()
    assert [(p["id"], p["login"], p["papel"], p["estado"]) for p in pessoas] == [
        (1, LOGIN_ADMIN, "admin", "ativo"),
        (id_m, LOGIN_M, "membro", "ativo"),
    ]
    assert {p["ultimo_acesso_dia"] for p in pessoas} == {"2026-12-01"}
    assert set(pessoas[0]) == {
        "id",
        "login",
        "nome",
        "papel",
        "estado",
        "criado_em",
        "ultimo_acesso_dia",
    }
    assert "senha" not in dono.get(f"{V1}/usuarios").text


def test_sem_sessao_ultimo_acesso_e_nulo(casa, config):
    dono, membro, id_m = casa
    assert membro.post(f"{V1}/eu/sair-de-todos").status_code == 204
    pessoa = next(p for p in dono.get(f"{V1}/usuarios").json() if p["id"] == id_m)
    assert pessoa["ultimo_acesso_dia"] is None


def test_membro_recebe_403_em_todas_as_rotas_de_usuarios(casa):
    _dono, membro, id_m = casa
    for resposta in (
        membro.get(f"{V1}/usuarios"),
        membro.patch(f"{V1}/usuarios/1", json={"estado": "desativado"}),
        membro.patch(f"{V1}/usuarios/{id_m}", json={"papel": "admin"}),
        membro.post(f"{V1}/usuarios/1/redefinicao"),
    ):
        assert assert_problema(resposta, 403)["type"].endswith("so_admin")


def test_admin_com_id_inexistente_recebe_404(casa):
    dono, _membro, _ = casa
    assert_problema(dono.patch(f"{V1}/usuarios/999", json={"estado": "desativado"}), 404)
    assert_problema(dono.post(f"{V1}/usuarios/999/redefinicao"), 404)


# --------------------------------------------------------------------- papel e estado


def test_desativar_revoga_sessoes_e_reativar_permite_entrar(casa, app):
    dono, membro, id_m = casa
    r = dono.patch(f"{V1}/usuarios/{id_m}", json={"estado": "desativado"})
    assert r.status_code == 200, r.text
    assert r.json()["estado"] == "desativado"
    assert_problema(membro.get(f"{V1}/eu"), 401)
    with _anonimo(app) as c:
        assert_problema(_login(c, LOGIN_M, SENHA_M), 401)
        assert dono.patch(f"{V1}/usuarios/{id_m}", json={"estado": "ativo"}).status_code == 200
        assert _login(c, LOGIN_M, SENHA_M).status_code == 204


def test_promover_e_rebaixar(casa):
    dono, membro, id_m = casa
    assert dono.patch(f"{V1}/usuarios/{id_m}", json={"papel": "admin"}).json()["papel"] == "admin"
    assert membro.get(f"{V1}/usuarios").status_code == 200  # agora e admin
    # Com outro admin, o dono pode se rebaixar; a sessao continua, mas perde as rotas.
    assert dono.patch(f"{V1}/usuarios/1", json={"papel": "membro"}).status_code == 200
    assert dono.get(f"{V1}/eu").json()["papel"] == "membro"
    assert_problema(dono.get(f"{V1}/usuarios"), 403)


@pytest.mark.parametrize("mudanca", [{"papel": "membro"}, {"estado": "desativado"}])
def test_unico_admin_nao_pode_sair_de_admin(casa, config, mudanca):
    dono, _membro, _ = casa
    antes = _usuarios(config)
    corpo = assert_problema(dono.patch(f"{V1}/usuarios/1", json=mudanca), 409)
    assert corpo["type"].endswith("ultimo_admin")
    assert _usuarios(config) == antes
    assert dono.get(f"{V1}/eu").status_code == 200


def test_admin_desativado_nao_conta_como_admin(casa, config):
    dono, _membro, id_m = casa
    assert dono.patch(f"{V1}/usuarios/{id_m}", json={"papel": "admin"}).status_code == 200
    assert dono.patch(f"{V1}/usuarios/{id_m}", json={"estado": "desativado"}).status_code == 200
    # O outro admin esta desativado: o dono continua sendo o unico admin ATIVO.
    assert_problema(dono.patch(f"{V1}/usuarios/1", json={"estado": "desativado"}), 409)


def test_patch_rejeita_estado_pendente_e_campos_extras(casa):
    dono, _membro, id_m = casa
    assert_problema(dono.patch(f"{V1}/usuarios/{id_m}", json={"estado": "pendente"}), 422)
    assert_problema(dono.patch(f"{V1}/usuarios/{id_m}", json={"senha_hash": "x"}), 422)


# ---------------------------------------------------------------------- redefinicao


def test_redefinicao_troca_a_senha_e_revoga_todas_as_sessoes(casa, app):
    dono, membro, id_m = casa
    dados = _redefinicao(dono, id_m)
    assert set(dados) == {"id", "codigo", "link", "expira_em"}
    assert dados["link"] == f"{BASE}/redefinir#{dados['codigo']}"
    assert datetime.fromisoformat(dados["expira_em"]) == INICIO + timedelta(minutes=30)
    with _anonimo(app) as c:
        r = _usar(c, dados["codigo"])
        assert r.status_code == 204, r.text
        assert "set-cookie" not in r.headers  # entra depois, pela tela de login
        assert_problema(membro.get(f"{V1}/eu"), 401)
        assert_problema(_login(c, LOGIN_M, SENHA_M), 401)
        assert _login(c, LOGIN_M, NOVA_SENHA).status_code == 204


def test_redefinicao_reusada_e_invalida(casa, app):
    dono, _membro, id_m = casa
    codigo = _redefinicao(dono, id_m)["codigo"]
    with _anonimo(app) as c:
        assert _usar(c, codigo).status_code == 204
        assert assert_problema(_usar(c, codigo, "outra-senha-nova"), 400)["type"].endswith(
            "codigo_invalido"
        )


def test_redefinicao_apos_30_min_e_invalida(casa, app, relogio):
    dono, _membro, id_m = casa
    codigo = _redefinicao(dono, id_m)["codigo"]
    relogio.avancar(minutes=30, seconds=1)
    with _anonimo(app) as c:
        assert assert_problema(_usar(c, codigo), 400)["type"].endswith("codigo_invalido")


def test_redefinicao_substituida_por_uma_nova_e_invalida(casa, app):
    dono, _membro, id_m = casa
    antigo = _redefinicao(dono, id_m)["codigo"]
    novo = _redefinicao(dono, id_m)["codigo"]
    with _anonimo(app) as c:
        assert assert_problema(_usar(c, antigo), 400)["type"].endswith("codigo_invalido")
        assert _usar(c, novo).status_code == 204


def test_codigo_de_convite_nao_serve_para_redefinicao(casa, app):
    dono, _membro, _ = casa
    convite = dono.post(f"{V1}/convites").json()["codigo"]
    with _anonimo(app) as c:
        assert_problema(_usar(c, convite), 400)
    assert len(dono.get(f"{V1}/convites").json()) == 1


def test_senha_fora_da_regra_nao_consome_o_codigo(casa, app):
    dono, _membro, id_m = casa
    codigo = _redefinicao(dono, id_m)["codigo"]
    with _anonimo(app) as c:
        assert assert_problema(_usar(c, codigo, "curta"), 422)["type"].endswith("senha_curta")
        assert _usar(c, codigo).status_code == 204


def test_admin_redefine_a_propria_senha(casa, app):
    dono, _membro, _ = casa
    codigo = _redefinicao(dono, 1)["codigo"]
    with _anonimo(app) as c:
        assert _usar(c, codigo).status_code == 204
        assert_problema(dono.get(f"{V1}/eu"), 401)
        assert_problema(_login(c, LOGIN_ADMIN, SENHA_ADMIN), 401)
        assert _login(c, LOGIN_ADMIN, NOVA_SENHA).status_code == 204
