"""Acesso pela API (Fase 3a): RF-03 (primeiro admin), RF-05 (sessao), RF-11 (hosts) e RNF-01.

Somente usuarios, senhas e bancos ficticios em `tmp_path`.
"""

import hashlib
import logging
import sqlite3
import threading
from datetime import UTC, datetime, timedelta

import pytest
from apoio_acesso import (
    CLIENTE_LOCAL,
    LOGIN_ADMIN,
    SENHA_ADMIN,
    cliente_autenticado,
    cliente_de,
    configurar_admin,
    criar_usuario,
    senhas_rapidas,
)
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.seguranca import GeradorCodigosSeguros, GeradorSenhas
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.conexao import aplicar_migracoes, conectar
from assistente.aplicacao.acesso import JaConfigurado, configurar_primeiro_admin
from assistente.config import carregar_config
from assistente.portas.acesso import USUARIO_INICIAL

TS_NET = "maquina.tail1234.ts.net"
INICIO = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
MAX_AGE = 20 * 24 * 3600


class RelogioFalso:
    def __init__(self, inicio: datetime = INICIO) -> None:
        self.agora = inicio

    def __call__(self) -> datetime:
        return self.agora

    def avancar(self, **delta: float) -> None:
        self.agora += timedelta(**delta)


def _config(tmp_path, **extra):
    env = {
        "ASSISTENTE_DB_PATH": str(tmp_path / "acesso.db"),
        "ASSISTENTE_SEGREDO": "segredo-de-teste",
    }
    env.update(extra)
    return carregar_config(env)


def _app(config, **kwargs):
    return criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas(), **kwargs)


def _cookie(resposta) -> str:
    cabecalhos = resposta.headers.get_list("set-cookie")
    assert len(cabecalhos) == 1, cabecalhos
    return cabecalhos[0]


def _atributos(set_cookie: str) -> tuple[str, dict[str, str]]:
    partes = [p.strip() for p in set_cookie.split(";")]
    nome_valor = partes[0]
    attrs = {}
    for p in partes[1:]:
        chave, _, valor = p.partition("=")
        attrs[chave.lower()] = valor
    return nome_valor, attrs


def _executar(db_path, sql, params=()):
    conn = sqlite3.connect(db_path)
    try:
        with conn:
            return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


# ------------------------------------------------------------- RF-03 primeiro admin


def test_primeira_abertura_estado_e_rotas_protegidas_401(tmp_path):
    app = _app(_config(tmp_path))
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}
        corpo = assert_problema(c.get(f"{V1}/categorias"), 401)
        assert corpo["type"].endswith(":nao_autenticado")
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": " Dono ", "nome": "Dono da casa", "senha": SENHA_ADMIN},
        )
        assert r.status_code == 204, r.text
        valor, attrs = _atributos(_cookie(r))
        assert valor.startswith("assistente_sessao=") and len(valor) > 40
        assert attrs["max-age"] == str(MAX_AGE)
        assert attrs["path"] == "/"
        assert attrs["samesite"] == "Strict"
        assert "httponly" in attrs and "secure" not in attrs
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": True}
        eu = c.get(f"{V1}/eu").json()
        assert eu == {
            "id": USUARIO_INICIAL,
            "login": "dono",
            "nome": "Dono da casa",
            "papel": "admin",
        }
        # os dados existentes (dono inicial) aparecem sem nenhuma outra acao
        assert len(c.get(f"{V1}/categorias").json()) == 17


def test_primeiro_admin_por_host_tailscale_403(tmp_path):
    app = _app(_config(tmp_path, ASSISTENTE_HOSTS_EXTRAS=TS_NET))
    with TestClient(app, base_url=f"https://{TS_NET}") as c:
        assert c.get(f"{V1}/acesso/estado").status_code == 200
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "intruso", "nome": "Intruso", "senha": "senha-do-intruso"},
        )
        corpo = assert_problema(r, 403)
        assert corpo["type"].endswith(":primeiro_acesso_so_local")
        assert "set-cookie" not in r.headers
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}


def test_primeiro_admin_com_host_local_forjado_por_outra_maquina_403(tmp_path):
    # Escutando em 0.0.0.0 o `Host` e do cliente: a conexao tambem precisa ser local.
    app = _app(_config(tmp_path, ASSISTENTE_HOST="0.0.0.0"))
    with TestClient(app, base_url=BASE, client=("192.168.0.50", 40000)) as c:
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "intruso", "nome": "Intruso", "senha": "senha-do-intruso"},
        )
        assert assert_problema(r, 403)["type"].endswith(":primeiro_acesso_so_local")
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}


@pytest.mark.parametrize(
    ("cabecalho", "valor"),
    [
        ("X-Forwarded-For", "100.64.0.7"),
        ("X-Forwarded-Host", "localhost"),
        ("X-Forwarded-Proto", "https"),
        ("Forwarded", "for=100.64.0.7;host=localhost"),
        ("Tailscale-User-Login", "alguem@exemplo"),
        ("Tailscale-User-Name", "Alguem"),
        ("Tailscale-Headers-Info", "https://tailscale.com/s/serve-headers"),
    ],
)
def test_primeiro_admin_via_proxy_403(tmp_path, cabecalho, valor):
    # `tailscale serve` conecta de 127.0.0.1: um aparelho da tailnet poderia forjar o Host.
    app = _app(_config(tmp_path))
    with TestClient(app, base_url="http://localhost", client=CLIENTE_LOCAL) as c:
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "intruso", "nome": "Intruso", "senha": "senha-do-intruso"},
            headers={cabecalho: valor},
        )
        assert assert_problema(r, 403)["type"].endswith(":primeiro_acesso_so_local")
        assert "set-cookie" not in r.headers
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}
        # sem o cabecalho de proxy, a mesma conexao local configura normalmente
        configurar_admin(c)


def test_primeiro_admin_depois_de_configurado_409_sem_alterar(tmp_path):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app) as c:
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "outro", "nome": "Outro", "senha": "outra-senha-qualquer"},
        )
        corpo = assert_problema(r, 409)
        assert corpo["type"].endswith(":ja_configurado")
        assert c.get(f"{V1}/eu").json()["login"] == LOGIN_ADMIN
    with cliente_de(app, LOGIN_ADMIN, SENHA_ADMIN) as c2:
        assert c2.get(f"{V1}/eu").status_code == 200


def test_primeiro_admin_concorrente_so_um_vence(tmp_path):
    caminho = tmp_path / "corrida.db"
    conn = conectar(caminho)
    aplicar_migracoes(conn)
    conn.close()
    barreira = threading.Barrier(2)
    resultados: list[str] = []

    def tentar(login: str) -> None:
        c = conectar(caminho)
        try:
            barreira.wait()
            configurar_primeiro_admin(
                AcessoSqlite(c),
                senhas_rapidas(),
                GeradorCodigosSeguros(),
                login=login,
                nome=login,
                senha=f"senha-longa-de-{login}",
            )
            resultados.append("venceu")
        except JaConfigurado:
            resultados.append("ja_configurado")
        finally:
            c.close()

    threads = [threading.Thread(target=tentar, args=(n,)) for n in ("primeiro", "segundo")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(resultados) == ["ja_configurado", "venceu"]
    assert _executar(caminho, "SELECT count(*) FROM sessoes") == [(1,)]
    assert _executar(caminho, "SELECT count(*) FROM usuarios WHERE estado = 'ativo'") == [(1,)]


@pytest.mark.parametrize(
    ("corpo", "codigo"),
    [
        ({"login": "dono", "nome": "Dono", "senha": "a" * 9}, "senha_curta"),
        ({"login": "dono", "nome": "Dono", "senha": "a" * 129}, "senha_longa"),
        ({"login": "dono", "nome": "Dono", "senha": "DONO"}, "senha_curta"),
        ({"login": "donodacasa", "nome": "Dono", "senha": "DonoDaCasa"}, "senha_igual_login"),
        ({"login": "do", "nome": "Dono", "senha": "senha-valida-1"}, "login_invalido"),
        ({"login": "dono casa", "nome": "Dono", "senha": "senha-valida-1"}, "login_invalido"),
        ({"login": "dono", "nome": " ", "senha": "senha-valida-1"}, "nome_invalido"),
    ],
)
def test_primeiro_admin_validacao_422_sem_ecoar(tmp_path, corpo, codigo):
    app = _app(_config(tmp_path))
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/acesso/primeiro-admin", json=corpo)
        problema = assert_problema(r, 422)
        assert problema["type"].endswith(f":{codigo}")
        assert corpo["senha"] not in r.text
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}


# ---------------------------------------------------------------------- RF-05 login


def test_login_sucesso_cookie_e_eu(tmp_path):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app):
        pass
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/sessao", json={"login": "DONO", "senha": SENHA_ADMIN})
        assert r.status_code == 204 and r.content == b""
        valor, attrs = _atributos(_cookie(r))
        assert attrs["samesite"] == "Strict" and "httponly" in attrs and "secure" not in attrs
        assert attrs["max-age"] == str(MAX_AGE) and attrs["path"] == "/"
        assert c.get(f"{V1}/eu").json()["login"] == LOGIN_ADMIN
    token = valor.split("=", 1)[1]
    # o banco guarda so o sha256 do token
    hashes = [h for (h,) in _executar(config.db_path, "SELECT token_hash FROM sessoes")]
    assert hashlib.sha256(token.encode()).hexdigest() in hashes
    assert token not in hashes


def test_cookie_secure_em_host_ts_net(tmp_path):
    app = _app(_config(tmp_path, ASSISTENTE_HOSTS_EXTRAS=TS_NET))
    with cliente_autenticado(app):
        pass
    base = f"https://{TS_NET}"
    with TestClient(app, base_url=base, headers={"origin": base}) as c:
        r = c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN})
        assert r.status_code == 204
        _, attrs = _atributos(_cookie(r))
        assert "secure" in attrs and attrs["samesite"] == "Strict"
        assert c.get(f"{V1}/eu").status_code == 200
        # Origin do nome Tailscale e aceito em escrita
        assert c.patch(f"{V1}/eu", json={"nome": "Dono pelo celular"}).status_code == 200


def test_hosts_tailscale_aceito_e_outro_ts_net_400(tmp_path):
    app = _app(_config(tmp_path, ASSISTENTE_HOSTS_EXTRAS=TS_NET))
    with TestClient(app, base_url=f"https://{TS_NET}") as c:
        assert c.get(f"{V1}/acesso/estado").status_code == 200
    with TestClient(app, base_url="https://evil.ts.net") as c:
        assert_problema(c.get(f"{V1}/acesso/estado"), 400)
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(
            f"{V1}/sessao",
            json={"login": "x", "senha": "y"},
            headers={"origin": "https://evil.ts.net"},
        )
        assert_problema(r, 403)


@pytest.mark.parametrize("caso", ["senha_errada", "inexistente", "desativado", "login_invalido"])
def test_login_falha_mensagem_unica(tmp_path, caso):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app):
        pass
    criar_usuario(config.db_path, "membro1", "senha-do-membro-1")
    if caso == "desativado":
        _executar(
            config.db_path, "UPDATE usuarios SET estado = 'desativado' WHERE login = 'membro1'"
        )
    credenciais = {
        "senha_errada": ("membro1", "senha-errada-123"),
        "inexistente": ("ninguem", "senha-do-membro-1"),
        "desativado": ("membro1", "senha-do-membro-1"),
        "login_invalido": ("x y", "senha-do-membro-1"),
    }[caso]
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/sessao", json={"login": credenciais[0], "senha": credenciais[1]})
        corpo = assert_problema(r, 401)
        assert corpo["type"].endswith(":credenciais_invalidas")
        assert corpo["detail"] == "Usuário ou senha incorretos."
        assert "set-cookie" not in r.headers
        assert credenciais[1] not in r.text


def test_login_com_admin_pendente_falha(tmp_path):
    app = _app(_config(tmp_path))
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/sessao", json={"login": "admin", "senha": "qualquer-senha-1"})
        assert assert_problema(r, 401)["type"].endswith(":credenciais_invalidas")


def test_rehash_quando_parametros_mudam(tmp_path):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app):
        pass
    antigo = GeradorSenhas(time_cost=2, memory_cost=8, parallelism=1).gerar_hash(SENHA_ADMIN)
    _executar(config.db_path, "UPDATE usuarios SET senha_hash = ? WHERE id = 1", (antigo,))
    with cliente_de(app, LOGIN_ADMIN, SENHA_ADMIN):
        pass
    ((novo,),) = _executar(config.db_path, "SELECT senha_hash FROM usuarios WHERE id = 1")
    assert novo != antigo and novo.startswith("$argon2id$v=19$m=8,t=1,p=1$")


# ---------------------------------------------------------------- RF-05 expiracao


def test_sessao_expira_so_apos_20_dias_sem_uso(tmp_path):
    config = _config(tmp_path)
    relogio = RelogioFalso()
    app = _app(config, relogio=relogio)
    with cliente_autenticado(app) as c:  # dia 0
        relogio.avancar(days=19)
        r = c.get(f"{V1}/eu")
        assert r.status_code == 200
        _, attrs = _atributos(_cookie(r))  # tocou: cookie reemitido com Max-Age renovado
        assert attrs["max-age"] == str(MAX_AGE)
        assert "set-cookie" not in c.get(f"{V1}/eu").headers  # no mesmo dia: sem toque
        relogio.avancar(days=19)  # dia 38: 19 dias desde o ultimo uso
        assert c.get(f"{V1}/eu").status_code == 200
        relogio.avancar(days=20, seconds=1)
        r = c.get(f"{V1}/eu")
        assert assert_problema(r, 401)["type"].endswith(":sessao_expirada")
        _, attrs = _atributos(_cookie(r))
        assert attrs["max-age"] == "0"
    assert _executar(config.db_path, "SELECT count(*) FROM sessoes") == [(0,)]


def test_exatamente_20_dias_ainda_vale(tmp_path):
    relogio = RelogioFalso()
    app = _app(_config(tmp_path), relogio=relogio)
    with cliente_autenticado(app) as c:
        relogio.avancar(days=20)
        assert c.get(f"{V1}/eu").status_code == 200


def test_limpeza_preguicosa_no_login(tmp_path):
    config = _config(tmp_path)
    relogio = RelogioFalso()
    app = _app(config, relogio=relogio)
    with cliente_autenticado(app):
        pass
    relogio.avancar(days=21)
    with cliente_de(app, LOGIN_ADMIN, SENHA_ADMIN):
        pass
    assert _executar(config.db_path, "SELECT count(*) FROM sessoes") == [(1,)]


class _AcessoRastreado(AcessoSqlite):
    def __init__(self, conn, relogio):
        super().__init__(conn, relogio)
        self._conn = conn

    def fechar(self):
        self._conn.close()


def test_cem_requisicoes_no_maximo_um_update(tmp_path):
    config = _config(tmp_path)
    relogio = RelogioFalso()
    comandos: list[str] = []

    def fabrica():
        conn = conectar(config.db_path)
        aplicar_migracoes(conn)
        conn.set_trace_callback(comandos.append)
        return _AcessoRastreado(conn, relogio)

    app = _app(config, relogio=relogio, acesso_factory=fabrica)
    with cliente_autenticado(app) as c:
        relogio.avancar(days=2)
        comandos.clear()
        for _ in range(100):
            assert c.get(f"{V1}/categorias").status_code == 200
    updates = [s for s in comandos if s.lstrip().upper().startswith("UPDATE SESSOES")]
    assert len(updates) == 1


# ------------------------------------------------------- RF-05 logout e revogacao


def test_logout_apaga_sessao_e_cookie(tmp_path):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app) as c:
        r = c.delete(f"{V1}/sessao")
        assert r.status_code == 204
        _, attrs = _atributos(_cookie(r))
        assert attrs["max-age"] == "0"
        assert_problema(c.get(f"{V1}/eu"), 401)
    assert _executar(config.db_path, "SELECT count(*) FROM sessoes") == [(0,)]


def test_sair_de_todos_derruba_todas(tmp_path):
    app = _app(_config(tmp_path))
    with cliente_autenticado(app) as c1, cliente_de(app, LOGIN_ADMIN, SENHA_ADMIN) as c2:
        assert c2.post(f"{V1}/eu/sair-de-todos").status_code == 204
        assert_problema(c1.get(f"{V1}/eu"), 401)
        assert_problema(c2.get(f"{V1}/eu"), 401)


def test_desativar_usuario_derruba_sessao(tmp_path):
    config = _config(tmp_path)
    app = _app(config)
    with cliente_autenticado(app):
        pass
    criar_usuario(config.db_path, "membro1", "senha-do-membro-1")
    with cliente_de(app, "membro1", "senha-do-membro-1") as c:
        assert c.get(f"{V1}/eu").json()["papel"] == "membro"
        _executar(
            config.db_path, "UPDATE usuarios SET estado = 'desativado' WHERE login = 'membro1'"
        )
        assert assert_problema(c.get(f"{V1}/eu"), 401)["type"].endswith(":nao_autenticado")


def test_trocar_senha_derruba_as_outras_sessoes(tmp_path):
    app = _app(_config(tmp_path))
    nova = "nova-senha-do-dono"
    with cliente_autenticado(app) as c1, cliente_de(app, LOGIN_ADMIN, SENHA_ADMIN) as c2:
        r = c1.post(f"{V1}/eu/senha", json={"senha_atual": "errada-123456", "nova_senha": nova})
        assert assert_problema(r, 400)["type"].endswith(":senha_atual_incorreta")
        r = c1.post(f"{V1}/eu/senha", json={"senha_atual": SENHA_ADMIN, "nova_senha": "curta"})
        assert assert_problema(r, 422)["type"].endswith(":senha_curta")
        r = c1.post(f"{V1}/eu/senha", json={"senha_atual": SENHA_ADMIN, "nova_senha": nova})
        assert r.status_code == 204
        assert c1.get(f"{V1}/eu").status_code == 200  # a atual continua
        assert_problema(c2.get(f"{V1}/eu"), 401)  # a outra caiu
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN})
        assert_problema(r, 401)
        assert c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": nova}).status_code == 204


def test_patch_eu_altera_nome(tmp_path):
    app = _app(_config(tmp_path))
    with cliente_autenticado(app) as c:
        r = c.patch(f"{V1}/eu", json={"nome": "  Novo Nome  "})
        assert r.status_code == 200 and r.json()["nome"] == "Novo Nome"
        assert c.get(f"{V1}/eu").json()["nome"] == "Novo Nome"
        corpo = assert_problema(c.patch(f"{V1}/eu", json={"nome": "x" * 61}), 422)
        assert corpo["type"].endswith(":nome_invalido")
        assert_problema(c.patch(f"{V1}/eu", json={"nome": "ok", "papel": "admin"}), 422)


def test_cookie_lixo_401_e_removido(tmp_path):
    app = _app(_config(tmp_path))
    with TestClient(app, base_url=BASE, cookies={"assistente_sessao": "x" * 300}) as c:
        r = c.get(f"{V1}/eu")
        assert assert_problema(r, 401)["type"].endswith(":nao_autenticado")
        assert _atributos(_cookie(r))[1]["max-age"] == "0"
    with TestClient(app, base_url=BASE, cookies={"assistente_sessao": "inexistente"}) as c:
        assert_problema(c.get(f"{V1}/eu"), 401)


# --------------------------------------------------------------- RNF-01 Origin (CSRF)


def test_post_com_sessao_sem_origin_403(tmp_path):
    app = _app(_config(tmp_path))
    with cliente_autenticado(app) as c:
        cookies = dict(c.cookies)
    with TestClient(app, base_url=BASE, cookies=cookies) as sem_origin:
        assert sem_origin.get(f"{V1}/eu").status_code == 200  # leitura: sem exigencia
        for metodo, caminho in [
            ("post", "/categorias"),
            ("patch", "/eu"),
            ("delete", "/sessao"),
            ("post", "/eu/sair-de-todos"),
        ]:
            r = getattr(sem_origin, metodo)(f"{V1}{caminho}")
            assert assert_problema(r, 403)["type"].endswith(":origem_ausente")
        r = sem_origin.post(
            f"{V1}/categorias",
            json={"nome": "Pets", "tipo": "saida"},
            headers={"origin": "http://site.example"},
        )
        assert assert_problema(r, 403)["type"].endswith(":origem_invalida")
        assert sem_origin.get(f"{V1}/eu").status_code == 200  # nada derrubou a sessao


def test_rota_publica_sem_cookie_aceita_sem_origin(tmp_path):
    app = _app(_config(tmp_path))
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        configurar_admin(c)  # sem Origin e sem cookie: aceito (curl/scripts)
    with TestClient(app, base_url=BASE, client=CLIENTE_LOCAL) as c:
        r = c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN})
        assert r.status_code == 204


# -------------------------------------------------------------------- hosts / aviso


def test_aviso_ao_escutar_em_todas_as_interfaces(tmp_path, caplog):
    caplog.set_level(logging.WARNING, logger="assistente.api")
    _app(_config(tmp_path, ASSISTENTE_HOST="0.0.0.0"))
    assert any("Tailscale" in r.getMessage() for r in caplog.records)
    caplog.clear()
    _app(_config(tmp_path))
    assert not caplog.records
