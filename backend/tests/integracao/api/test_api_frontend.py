"""Servir o build do site (ASSISTENTE_FRONTEND_DIR): SPA, CSP, cache e sem path traversal."""

import os

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas
from apoio_api import BASE, EXEMPLOS, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.api.rotas.frontend import _resolver
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

CSP = (
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
    "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
)
INDEX = "<!doctype html><title>site-falso</title><script type=module src=/assets/app-1a2b.js>"
SEGREDO = "conteudo-fora-da-pasta-do-site"


def _config(tmp_path, frontend=None):
    env = {
        "ASSISTENTE_DB_PATH": str(tmp_path / "api.db"),
        "ASSISTENTE_SEGREDO": "segredo-de-teste",
        "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
    }
    if frontend is not None:
        env["ASSISTENTE_FRONTEND_DIR"] = str(frontend)
    return carregar_config(env)


@pytest.fixture
def dist(tmp_path):
    pasta = tmp_path / "frontend" / "dist"
    (pasta / "assets").mkdir(parents=True)
    (pasta / "index.html").write_text(INDEX, encoding="utf-8")
    (pasta / "assets" / "app-1a2b.js").write_bytes(b"console.log(1)\n")
    (pasta / "assets" / "estilo-9f.css").write_text("body{}\n", encoding="utf-8")
    (pasta / "favicon.svg").write_text("<svg/>", encoding="utf-8")
    (pasta / ".env").write_text(SEGREDO, encoding="utf-8")
    (tmp_path / "frontend" / "segredo.txt").write_text(SEGREDO, encoding="utf-8")
    return pasta


@pytest.fixture
def site(tmp_path, dist):
    app = criar_app(_config(tmp_path, dist), ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        yield c


# ------------------------------------------------------------------ sem o site


@pytest.mark.parametrize("com_pasta_sem_index", [False, True])
def test_sem_site_comportamento_igual(tmp_path, com_pasta_sem_index):
    pasta = None
    if com_pasta_sem_index:
        pasta = tmp_path / "vazia"
        pasta.mkdir()
    app = criar_app(_config(tmp_path, pasta), ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        assert_problema(c.get("/"), 404)
        assert_problema(c.get("/transacoes"), 404)
        assert c.get(f"{V1}/saude").status_code == 200
        assert c.get("/docs").status_code == 200
    assert not any(getattr(r, "path", "") == "/{caminho:path}" for r in app.routes)


# ------------------------------------------------------------------ com o site


def test_raiz_serve_index_com_csp(site):
    r = site.get("/")
    assert r.status_code == 200
    assert r.text == INDEX
    assert r.headers["content-type"].startswith("text/html")
    assert r.headers["content-security-policy"] == CSP
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["cache-control"] == "no-cache"


@pytest.mark.parametrize("rota", ["/transacoes", "/transacoes/", "/importar", "/painel/2026-05"])
def test_fallback_spa(site, rota):
    r = site.get(rota)
    assert r.status_code == 200
    assert r.text == INDEX
    assert r.headers["content-security-policy"] == CSP
    assert r.headers["cache-control"] == "no-cache"


def test_head_na_raiz(site):
    r = site.head("/")
    assert r.status_code == 200
    assert r.headers["content-security-policy"] == CSP


def test_assets_com_cache_longo_e_tipo_certo(site):
    r = site.get("/assets/app-1a2b.js")
    assert r.status_code == 200
    assert r.text == "console.log(1)\n"
    assert r.headers["content-type"].startswith("text/javascript")
    assert r.headers["cache-control"] == "public, max-age=31536000, immutable"
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "content-security-policy" not in r.headers
    css = site.get("/assets/estilo-9f.css")
    assert css.headers["content-type"].startswith("text/css")


def test_arquivo_fora_de_assets_sem_cache_longo(site):
    r = site.get("/favicon.svg")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("image/svg+xml")
    assert r.headers["cache-control"] == "no-cache"


def test_arquivo_inexistente_com_extensao_e_404(site):
    assert_problema(site.get("/assets/nao-existe.js"), 404)


@pytest.mark.parametrize("rota", ["/assets/app-1a2b.js.", "/assets/app-1a2b.js%20"])
def test_apelido_windows_com_ponto_ou_espaco_no_fim_nao_serve_asset(site, rota):
    r = site.get(rota)
    assert "immutable" not in r.headers.get("cache-control", "")
    assert r.text != "console.log(1)\n"


@pytest.mark.parametrize(
    "rota",
    [
        "/api/v1/inexistente",
        "/api",
        "/api/",
        "/api/qualquer/coisa",
        "/docs/x",
        "/redoc/x",
        "/openapi.json/x",
        "/API/v1/meses",
        "/Api",
        "/DOCS/x",
    ],
)
def test_prefixos_reservados_continuam_rfc7807(site, rota):
    corpo = assert_problema(site.get(rota), 404)
    assert corpo["type"].endswith("rota_inexistente")


def test_api_e_docs_intactos(site):
    r = site.get(f"{V1}/saude")
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    assert "content-security-policy" not in r.headers
    assert site.get(f"{V1}/meses").json() == []
    assert site.get("/docs").status_code == 200
    assert site.get("/redoc").status_code == 200
    esquema = site.get("/openapi.json").json()
    assert all("caminho" not in p for p in esquema["paths"])


def test_metodo_errado_na_api_continua_405(site):
    assert_problema(site.post(f"{V1}/meses"), 405)
    assert_problema(site.delete(f"{V1}/saude"), 405)


@pytest.mark.parametrize(
    "rota",
    [
        "/.env",
        "/%2e%2e/segredo.txt",
        "/assets/..%2f..%2fsegredo.txt",
        "/assets/%2e%2e/%2e%2e/segredo.txt",
        "/..%5csegredo.txt",
        "/C:%5cWindows%5cwin.ini",
        "/index.html::$DATA",
        "/%00index.html",
    ],
)
def test_sem_path_traversal_nem_ocultos(site, rota):
    r = site.get(rota)
    assert SEGREDO not in r.text
    assert r.status_code in (400, 404)


def test_link_simbolico_para_fora_recusado(tmp_path, dist):
    try:
        os.symlink(tmp_path / "frontend" / "segredo.txt", dist / "link.txt")
    except (OSError, NotImplementedError):
        pytest.skip("sem permissao para criar link simbolico neste sistema")
    app = criar_app(_config(tmp_path, dist), ia=ClassificadorFalso())
    with TestClient(app, base_url=BASE) as c:
        r = c.get("/link.txt")
    assert r.status_code == 404
    assert SEGREDO not in r.text


@pytest.mark.parametrize(
    "relativo",
    [
        "../segredo.txt",
        "assets/../../segredo.txt",
        "..\\segredo.txt",
        "assets/..\\..\\segredo.txt",
        ".env",
        "assets/.oculto",
        "C:/Windows/win.ini",
        "index.html::$DATA",
        "index.html\x00",
        "",
        "assets",
    ],
)
def test_resolver_recusa_fora_da_pasta(dist, relativo):
    assert _resolver(dist.resolve(), relativo) is None


def test_resolver_aceita_dentro_da_pasta(dist):
    base = dist.resolve()
    assert _resolver(base, "assets/app-1a2b.js") == base / "assets" / "app-1a2b.js"
    assert _resolver(base, "index.html") == base / "index.html"
    assert _resolver(base, "assets//app-1a2b.js") == base / "assets" / "app-1a2b.js"
    assert _resolver(base, "assets/../index.html") is None  # `..` nunca e aceito
