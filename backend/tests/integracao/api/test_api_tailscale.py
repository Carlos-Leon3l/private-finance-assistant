"""Acesso pelo celular via `tailscale serve`, simulado ponta a ponta (RF-11, RF-13).

O `tailscale serve --bg 8000` termina o HTTPS da tailnet e repassa a requisicao para
`http://127.0.0.1:8000`: a conexao chega do proprio PC, com o `Host` do nome `.ts.net` e
cabecalhos de proxy (`X-Forwarded-*`, `Tailscale-User-*`). Aqui o `TestClient` imita
exatamente isso. Nenhuma rede real, nomes de maquina e tailnet ficticios.
"""

import pytest
from apoio_acesso import (
    CLIENTE_LOCAL,
    LOGIN_ADMIN,
    SENHA_ADMIN,
    cliente_autenticado,
    senhas_rapidas,
)
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

TS_NET = "maquina.tail1234.ts.net"
ORIGEM_TS = f"https://{TS_NET}"
# Cabecalhos que um proxy como o `tailscale serve` acrescenta (valores ficticios).
CABECALHOS_PROXY = {
    "x-forwarded-for": "100.64.0.7",
    "x-forwarded-proto": "https",
    "x-forwarded-host": TS_NET,
    "tailscale-user-login": "pessoa@example.com",
    "tailscale-user-name": "Pessoa Ficticia",
}


def _app(tmp_path, hosts_extras: str | None = TS_NET):
    env = {
        "ASSISTENTE_DB_PATH": str(tmp_path / "tailscale.db"),
        "ASSISTENTE_SEGREDO": "segredo-de-teste",
    }
    if hosts_extras is not None:
        env["ASSISTENTE_HOSTS_EXTRAS"] = hosts_extras
    return criar_app(carregar_config(env), ia=ClassificadorFalso(), senhas=senhas_rapidas())


def _atributos(resposta) -> dict[str, str]:
    (cabecalho,) = resposta.headers.get_list("set-cookie")
    attrs = {}
    for parte in cabecalho.split(";")[1:]:
        chave, _, valor = parte.strip().partition("=")
        attrs[chave.lower()] = valor
    return attrs


def _celular(app, host: str = TS_NET, origem: str | None = ORIGEM_TS) -> TestClient:
    """Navegador do celular atras do `tailscale serve` (conexao local, Host `.ts.net`)."""
    cabecalhos = dict(CABECALHOS_PROXY)
    if origem is not None:
        cabecalhos["origin"] = origem
    return TestClient(app, base_url=f"https://{host}", client=CLIENTE_LOCAL, headers=cabecalhos)


def test_celular_pelo_tailscale_entra_le_escreve_e_sai_com_cookie_secure(tmp_path):
    app = _app(tmp_path)
    with cliente_autenticado(app):  # o dono configurou o admin no proprio PC
        pass
    with _celular(app) as c:
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": True}
        assert c.get(f"{V1}/eu").status_code == 401

        r = c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN})
        assert r.status_code == 204
        attrs = _atributos(r)
        assert "secure" in attrs and "httponly" in attrs and attrs["samesite"] == "Strict"

        assert c.get(f"{V1}/eu").json()["login"] == LOGIN_ADMIN
        assert c.get(f"{V1}/categorias").status_code == 200
        assert c.patch(f"{V1}/eu", json={"nome": "Dono pelo celular"}).status_code == 200

        # Escrita com Origin de outro nome da tailnet: recusada mesmo com a sessao valida
        r = c.patch(
            f"{V1}/eu", json={"nome": "x"}, headers={"origin": "https://outra.tail1234.ts.net"}
        )
        assert_problema(r, 403)

        r = c.delete(f"{V1}/sessao")
        assert r.status_code == 204
        attrs = _atributos(r)
        assert attrs["max-age"] == "0" and "secure" in attrs
        assert c.get(f"{V1}/eu").status_code == 401


def test_escrita_com_sessao_sem_origin_recusada_pelo_tailscale(tmp_path):
    app = _app(tmp_path)
    with cliente_autenticado(app):
        pass
    with _celular(app, origem=None) as c:
        assert (
            c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN}).status_code
            == 204
        )
        corpo = assert_problema(c.patch(f"{V1}/eu", json={"nome": "x"}), 403)
        assert corpo["type"].endswith(":origem_ausente")


def test_primeiro_admin_nunca_pelo_tailscale(tmp_path):
    """Ninguem na tailnet "toma" a instalacao antes do dono, nem forjando `Host: localhost`."""
    app = _app(tmp_path)
    with _celular(app) as c:
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "intruso", "nome": "Intruso", "senha": "senha-ficticia-123"},
        )
        assert assert_problema(r, 403)["type"].endswith(":primeiro_acesso_so_local")
    with _celular(app, host="localhost", origem="http://localhost") as c:
        r = c.post(
            f"{V1}/acesso/primeiro-admin",
            json={"login": "intruso", "nome": "Intruso", "senha": "senha-ficticia-123"},
        )
        assert assert_problema(r, 403)["type"].endswith(":primeiro_acesso_so_local")
    with TestClient(app, base_url=BASE) as c:
        assert c.get(f"{V1}/acesso/estado").json() == {"configurado": False}


@pytest.mark.parametrize(
    "host",
    [
        "outra.tail1234.ts.net",
        "evil.ts.net",
        "tail1234.ts.net",
        f"{TS_NET}.evil.example",
        "x" + TS_NET,
        "192.168.0.10",
    ],
)
def test_hosts_extras_nao_abre_para_outros_hosts(tmp_path, host):
    app = _app(tmp_path)
    with _celular(app, host=host, origem=f"https://{host}") as c:
        assert_problema(c.get(f"{V1}/acesso/estado"), 400)
        assert_problema(c.get("/"), 400)


def test_sem_hosts_extras_o_nome_ts_net_e_recusado(tmp_path):
    app = _app(tmp_path, hosts_extras=None)
    with _celular(app) as c:
        assert_problema(c.get(f"{V1}/acesso/estado"), 400)


def test_proxy_que_reescreve_host_ainda_funciona_sem_secure(tmp_path):
    """Plano B documentado: se o proxy trocar o `Host` por 127.0.0.1, o login continua
    funcionando (o `Origin` `.ts.net` esta na allowlist); so o `Secure` deixa de sair."""
    app = _app(tmp_path)
    with cliente_autenticado(app):
        pass
    with _celular(app, host="127.0.0.1:8000") as c:
        r = c.post(f"{V1}/sessao", json={"login": LOGIN_ADMIN, "senha": SENHA_ADMIN})
        assert r.status_code == 204
        assert "secure" not in _atributos(r)
        assert c.patch(f"{V1}/eu", json={"nome": "Dono"}).status_code == 200
