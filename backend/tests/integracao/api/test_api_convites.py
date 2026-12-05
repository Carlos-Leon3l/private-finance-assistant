"""Convites pela API (RF-07) e limite de codigos (RF-06). Somente dados ficticios em `tmp_path`.

- O codigo so aparece na resposta do `POST /convites` (uma vez); o banco guarda so o hash.
- Aceite: transacao unica (membro ativo + 17 categorias + codigo consumido + sessao).
- Codigo inexistente, expirado, usado ou revogado -> mesmo 400 `codigo_invalido`.
"""

import hashlib
import re
import sqlite3
import threading
from datetime import UTC, datetime, timedelta

import pytest
from apoio_acesso import cliente_autenticado, cliente_de, criar_usuario, senhas_rapidas
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.api.limite import LimitadorTentativas
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config
from assistente.dominio.acesso import normalizar_codigo

INICIO = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
LOGIN_NOVO = "convidada"
SENHA_NOVA = "senha-ficticia-convidada"
_FORMATO = re.compile(r"[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}")


class RelogioFalso:
    def __init__(self, inicio: datetime = INICIO) -> None:
        self.agora = inicio

    def __call__(self) -> datetime:
        return self.agora

    def avancar(self, **delta: float) -> None:
        self.agora += timedelta(**delta)


class CronometroFalso:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


@pytest.fixture
def relogio():
    return RelogioFalso()


@pytest.fixture
def cron():
    return CronometroFalso()


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "convites.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
        }
    )


@pytest.fixture
def app(config, relogio, cron):
    return criar_app(
        config,
        ia=ClassificadorFalso(),
        senhas=senhas_rapidas(),
        relogio=relogio,
        limitador=LimitadorTentativas(cron),
    )


@pytest.fixture
def admin(app):
    with cliente_autenticado(app) as c:
        yield c


@pytest.fixture
def anonimo(app):
    """Navegador sem sessao (com `Origin`, como o app na mesma origem)."""
    with TestClient(app, base_url=BASE, headers={"origin": BASE}) as c:
        yield c


def _convidar(admin) -> dict:
    r = admin.post(f"{V1}/convites")
    assert r.status_code == 201, r.text
    return r.json()


def _aceitar(cliente, codigo: str, login: str = LOGIN_NOVO, senha: str = SENHA_NOVA):
    return cliente.post(
        f"{V1}/convites/aceitar",
        json={"codigo": codigo, "login": login, "nome": "Convidada", "senha": senha},
    )


def _consulta(db_path, sql, params=()):
    conn = sqlite3.connect(db_path)
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


# ----------------------------------------------------------------------------- criar


def test_convite_devolve_codigo_link_e_prazo_uma_vez(admin, config):
    dados = _convidar(admin)
    assert set(dados) == {"id", "codigo", "link", "expira_em"}
    assert _FORMATO.fullmatch(dados["codigo"])
    assert dados["link"] == f"{BASE}/convite#{dados['codigo']}"
    assert datetime.fromisoformat(dados["expira_em"]) == INICIO + timedelta(hours=24)

    # So o hash do codigo normalizado vai para o banco; o texto nao aparece em lugar nenhum.
    esperado = hashlib.sha256(normalizar_codigo(dados["codigo"]).encode()).hexdigest()
    linhas = _consulta(config.db_path, "SELECT codigo_hash, tipo FROM codigos_acesso")
    assert linhas == [(esperado, "convite")]
    bruto = config.db_path.read_bytes()
    assert normalizar_codigo(dados["codigo"]).encode() not in bruto

    # A listagem nao devolve o codigo.
    lista = admin.get(f"{V1}/convites").json()
    assert lista == [
        {"id": dados["id"], "criado_em": lista[0]["criado_em"], "expira_em": dados["expira_em"]}
    ]
    assert dados["codigo"] not in admin.get(f"{V1}/convites").text


def test_link_usa_a_origem_da_requisicao(app):
    with cliente_autenticado(app, base_url="http://localhost:8000") as c:
        assert c.post(f"{V1}/convites").json()["link"].startswith("http://localhost:8000/convite#")


def test_membro_recebe_403_so_admin_em_convites(app, config):
    criar_usuario(config.db_path, "membro.a", "senha-ficticia-membro")
    with (
        cliente_autenticado(app) as dono,
        cliente_de(app, "membro.a", "senha-ficticia-membro") as m,
    ):
        convite = _convidar(dono)
        for metodo, rota in (
            ("post", f"{V1}/convites"),
            ("get", f"{V1}/convites"),
            ("delete", f"{V1}/convites/{convite['id']}"),
        ):
            corpo = assert_problema(getattr(m, metodo)(rota), 403)
            assert corpo["type"].endswith("so_admin"), rota
        assert len(dono.get(f"{V1}/convites").json()) == 1


def test_anonimo_recebe_401(anonimo):
    assert_problema(anonimo.post(f"{V1}/convites"), 401)
    assert_problema(anonimo.get(f"{V1}/convites"), 401)


# ---------------------------------------------------------------------------- aceitar


def test_aceite_cria_membro_com_categorias_proprias_e_abre_sessao(app, admin, anonimo, config):
    codigo = _convidar(admin)["codigo"]
    r = _aceitar(anonimo, codigo.lower().replace("-", " "))  # o dominio normaliza
    assert r.status_code == 204, r.text
    assert "assistente_sessao=" in r.headers["set-cookie"]

    eu = anonimo.get(f"{V1}/eu").json()
    assert eu["login"] == LOGIN_NOVO and eu["papel"] == "membro"
    categorias = anonimo.get(f"{V1}/categorias").json()
    assert len(categorias) == 17
    ids_dono = {c["id"] for c in admin.get(f"{V1}/categorias").json()}
    assert not ids_dono & {c["id"] for c in categorias}
    assert anonimo.get(f"{V1}/transacoes").json()["itens"] == []
    # As listas de mercado da casa aparecem para o novo usuario.
    assert anonimo.get(f"{V1}/mercado/ativos").json() == admin.get(f"{V1}/mercado/ativos").json()

    # Convite consumido: some da lista, e o estado no banco e `ativo`.
    assert admin.get(f"{V1}/convites").json() == []
    linhas = _consulta(
        config.db_path, "SELECT papel, estado FROM usuarios WHERE login = ?", (LOGIN_NOVO,)
    )
    assert linhas == [("membro", "ativo")]


def test_convite_usado_duas_vezes_cria_um_usuario(admin, anonimo, config):
    codigo = _convidar(admin)["codigo"]
    assert _aceitar(anonimo, codigo).status_code == 204
    r = _aceitar(anonimo, codigo, login="outra.pessoa")
    assert assert_problema(r, 400)["type"].endswith("codigo_invalido")
    assert _consulta(config.db_path, "SELECT count(*) FROM usuarios") == [(2,)]


def test_convite_usado_em_paralelo_cria_exatamente_um_usuario(app, admin, config):
    codigo = _convidar(admin)["codigo"]
    barreira = threading.Barrier(4)
    status: list[int] = []

    def tentar(i: int) -> None:
        with TestClient(app, base_url=BASE) as c:
            barreira.wait()
            status.append(_aceitar(c, codigo, login=f"pessoa.{i}").status_code)

    threads = [threading.Thread(target=tentar, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(status) == [204, 400, 400, 400]
    assert _consulta(config.db_path, "SELECT count(*) FROM usuarios") == [(2,)]
    assert _consulta(
        config.db_path, "SELECT count(*) FROM codigos_acesso WHERE usado_em IS NOT NULL"
    ) == [(1,)]


def test_convite_expirado_e_invalido(admin, anonimo, relogio):
    codigo = _convidar(admin)["codigo"]
    relogio.avancar(hours=24, seconds=1)
    assert assert_problema(_aceitar(anonimo, codigo), 400)["type"].endswith("codigo_invalido")


def test_convite_revogado_e_invalido(admin, anonimo):
    dados = _convidar(admin)
    assert admin.delete(f"{V1}/convites/{dados['id']}").status_code == 204
    assert admin.get(f"{V1}/convites").json() == []
    assert assert_problema(_aceitar(anonimo, dados["codigo"]), 400)["type"].endswith(
        "codigo_invalido"
    )
    # Revogar de novo (ou id inexistente) -> 404.
    assert_problema(admin.delete(f"{V1}/convites/{dados['id']}"), 404)
    assert_problema(admin.delete(f"{V1}/convites/999999"), 404)


def test_codigos_invalidos_tem_a_mesma_resposta(admin, anonimo):
    _convidar(admin)
    corpos = []
    for codigo in ("0000-0000-0000", "curto", "!!!!-????-****"):
        corpo = assert_problema(_aceitar(anonimo, codigo), 400)
        corpos.append((corpo["type"], corpo["detail"]))
    assert len(set(corpos)) == 1
    assert corpos[0][0].endswith("codigo_invalido")


def test_login_em_uso_mantem_o_convite_valido(admin, anonimo, config):
    codigo = _convidar(admin)["codigo"]
    r = _aceitar(anonimo, codigo, login="DONO")  # o login do admin, sem diferenciar maiusculas
    assert assert_problema(r, 409)["type"].endswith("login_em_uso")
    assert len(admin.get(f"{V1}/convites").json()) == 1
    assert _aceitar(anonimo, codigo).status_code == 204


def test_senha_fora_da_regra_mantem_o_convite_valido(admin, anonimo):
    codigo = _convidar(admin)["codigo"]
    assert assert_problema(_aceitar(anonimo, codigo, senha="curta"), 422)["type"].endswith(
        "senha_curta"
    )
    assert _aceitar(anonimo, codigo).status_code == 204


def test_falhas_de_codigo_contam_no_limite_e_bloqueiam_sem_argon2(app, admin, anonimo, cron):
    codigo = _convidar(admin)["codigo"]
    for _ in range(10):
        assert _aceitar(anonimo, "0000-0000-0000").status_code == 400
    r = _aceitar(anonimo, codigo)  # ate o codigo certo e barrado durante o bloqueio
    assert assert_problema(r, 429)["type"].endswith("muitas_tentativas")
    assert int(r.headers["retry-after"]) > 0
    r = anonimo.post(f"{V1}/redefinicoes/usar", json={"codigo": codigo, "nova_senha": "x" * 12})
    assert_problema(r, 429)
    cron.t += 15 * 60 + 1
    assert _aceitar(anonimo, codigo).status_code == 204


def test_aceite_publico_dispensa_origin_sem_cookie(admin, app):
    codigo = _convidar(admin)["codigo"]
    with TestClient(app, base_url=BASE) as c:  # cliente sem Origin e sem cookie
        assert _aceitar(c, codigo).status_code == 204
