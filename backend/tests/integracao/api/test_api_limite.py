"""Limite de tentativas (RF-06): por login, global e de codigos, com relogio injetado.

Durante o bloqueio o Argon2 nao roda: o servico de senhas espiao conta as verificacoes.
"""

import pytest
from apoio_acesso import LOGIN_ADMIN, SENHA_ADMIN, cliente_autenticado, senhas_rapidas
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.api.limite import LimitadorTentativas
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

JANELA = 15 * 60


class SenhasEspias:
    """Delegam ao Argon2 rapido e contam quantas verificacoes rodaram."""

    def __init__(self) -> None:
        self._real = senhas_rapidas()
        self.verificacoes = 0

    def gerar_hash(self, senha: str) -> str:
        return self._real.gerar_hash(senha)

    def verificar(self, hash_senha, senha: str) -> bool:
        self.verificacoes += 1
        return self._real.verificar(hash_senha, senha)

    def verificar_ficticio(self, senha: str) -> bool:
        self.verificacoes += 1
        return self._real.verificar_ficticio(senha)

    def precisa_rehash(self, hash_senha: str) -> bool:
        return self._real.precisa_rehash(hash_senha)


class Cronometro:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


@pytest.fixture
def ambiente(tmp_path):
    config = carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "limite.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
        }
    )
    cron = Cronometro()
    senhas = SenhasEspias()
    app = criar_app(
        config, ia=ClassificadorFalso(), senhas=senhas, limitador=LimitadorTentativas(cron)
    )
    with cliente_autenticado(app):
        pass
    return app, cron, senhas


def _login(c, login=LOGIN_ADMIN, senha="senha-errada-0"):
    return c.post(f"{V1}/sessao", json={"login": login, "senha": senha})


def test_sexta_tentativa_do_login_429_sem_argon2(ambiente):
    app, cron, senhas = ambiente
    with TestClient(app, base_url=BASE) as c:
        for _ in range(5):
            assert_problema(_login(c), 401)
            cron.t += 10
        antes = senhas.verificacoes
        r = _login(c, senha=SENHA_ADMIN)  # ate a senha certa e recusada no bloqueio
        corpo = assert_problema(r, 429)
        assert corpo["type"].endswith(":muitas_tentativas")
        espera = int(r.headers["retry-after"])
        assert 0 < espera <= JANELA
        assert senhas.verificacoes == antes  # sem custo de CPU
        # o login com outra grafia (maiusculas/espacos) e o mesmo login
        assert_problema(_login(c, login=f" {LOGIN_ADMIN.upper()} "), 429)
        cron.t += espera
        assert _login(c, senha=SENHA_ADMIN).status_code == 204


def test_sucesso_zera_o_contador_do_login(ambiente):
    app, _, _ = ambiente
    with TestClient(app, base_url=BASE, headers={"origin": BASE}) as c:
        for _ in range(4):
            assert_problema(_login(c), 401)
        assert _login(c, senha=SENHA_ADMIN).status_code == 204
        for _ in range(4):
            assert_problema(_login(c), 401)
        assert _login(c, senha=SENHA_ADMIN).status_code == 204


def test_31a_falha_global_bloqueia_login_limpo(ambiente):
    app, cron, senhas = ambiente
    with TestClient(app, base_url=BASE) as c:
        for i in range(30):
            assert_problema(_login(c, login=f"inexistente{i % 10}"), 401)
        antes = senhas.verificacoes
        r = _login(c, senha=SENHA_ADMIN)  # login diferente e ainda limpo
        assert_problema(r, 429)
        assert int(r.headers["retry-after"]) > 0
        assert senhas.verificacoes == antes
        cron.t += JANELA + 1
        assert _login(c, senha=SENHA_ADMIN).status_code == 204


def test_senha_atual_errada_conta_no_limite_do_login(ambiente):
    app, _, senhas = ambiente
    with TestClient(app, base_url=BASE, headers={"origin": BASE}) as c:
        assert _login(c, senha=SENHA_ADMIN).status_code == 204
        troca = {"senha_atual": "senha-errada-9", "nova_senha": "nova-senha-123"}
        for _ in range(5):
            assert_problema(c.post(f"{V1}/eu/senha", json=troca), 400)
        antes = senhas.verificacoes
        assert_problema(c.post(f"{V1}/eu/senha", json=troca), 429)
        assert senhas.verificacoes == antes
        assert_problema(_login(c, senha=SENHA_ADMIN), 429)


# ------------------------------------------------------------------ unidade do limitador


def test_limitador_codigos_global():
    cron = Cronometro()
    lim = LimitadorTentativas(cron)
    for _ in range(9):
        lim.falha_codigo()
    assert lim.espera_codigos() is None
    lim.falha_codigo()
    espera = lim.espera_codigos()
    assert espera is not None and 0 < espera <= JANELA
    cron.t += JANELA
    assert lim.espera_codigos() is None


def test_limitador_janela_deslizante():
    cron = Cronometro()
    lim = LimitadorTentativas(cron)
    for _ in range(4):
        lim.falha_login("ana")
    cron.t += 600
    lim.falha_login("ana")
    assert lim.espera_login("ana") == JANELA - 600  # a mais antiga sai primeiro
    cron.t += JANELA - 600
    assert lim.espera_login("ana") is None  # 4 saem da janela, resta 1
    assert lim.espera_login("bruno") is None


def test_limitador_nao_cresce_sem_fim():
    lim = LimitadorTentativas(Cronometro(), max_chaves=3, max_global=10_000)
    for i in range(10):
        lim.falha_login(f"login{i}")
    assert len(lim._por_login) == 3
