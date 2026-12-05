"""Negar por padrao (RF-09): toda rota `/api/v1/*` fora da lista publica exige sessao.

O teste percorre as rotas do app (pelo OpenAPI, que lista todas as rotas da API) e chama
cada uma sem cookie: tem de responder 401 `nao_autenticado`. Uma rota nova esquecida
sem `EXIGE_SESSAO` faz o teste falhar (ver `test_rota_nova_sem_dependencia_e_detectada`).
"""

import re
from dataclasses import replace

from apoio_acesso import senhas_rapidas
from apoio_api import BASE, V1, assert_problema
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso

# As unicas rotas publicas da spec (RF-09). As da #39 ja ficam listadas aqui.
PUBLICAS = {
    ("get", "/api/v1/acesso/estado"),
    ("post", "/api/v1/acesso/primeiro-admin"),
    ("post", "/api/v1/sessao"),
    ("post", "/api/v1/convites/aceitar"),
    ("post", "/api/v1/redefinicoes/usar"),
}
_PARAMETRO = re.compile(r"\{[^}]+\}")


def _todas_as_rotas(rotas, prefixo: str = ""):
    """Achata `app.routes` (inclusive rotas com `include_in_schema=False`). No FastAPI
    atual cada `include_router` vira um `_IncludedRouter` com o router original."""
    for rota in rotas:
        original = getattr(rota, "original_router", None)
        if original is not None:
            yield from _todas_as_rotas(original.routes, prefixo + rota.include_context.prefix)
        elif isinstance(getattr(rota, "path", None), str):
            for metodo in getattr(rota, "methods", None) or ():
                yield metodo.lower(), prefixo + rota.path


def _rotas_api(app: FastAPI) -> list[tuple[str, str]]:
    return sorted(
        {
            (metodo, caminho)
            for metodo, caminho in _todas_as_rotas(app.routes)
            if caminho.startswith(V1) and metodo not in ("head", "options")
        }
    )


def test_enumeracao_cobre_o_openapi(app):
    esquema = {(m, p) for p, ops in app.openapi()["paths"].items() if p.startswith(V1) for m in ops}
    assert esquema <= set(_rotas_api(app))


def _rotas_sem_sessao(app: FastAPI) -> list[tuple[str, str]]:
    abertas = []
    with TestClient(app, base_url=BASE, raise_server_exceptions=False) as c:
        for metodo, caminho in _rotas_api(app):
            if (metodo, caminho) in PUBLICAS:
                continue
            r = c.request(metodo.upper(), _PARAMETRO.sub("1", caminho))
            tipo = (
                r.json().get("type", "")
                if r.headers.get("content-type", "").startswith("application/problem+json")
                else ""
            )
            if r.status_code != 401 or not tipo.endswith(":nao_autenticado"):
                abertas.append((metodo, caminho))
    return abertas


def test_ha_rotas_suficientes_para_verificar(app):
    rotas = _rotas_api(app)
    assert len(rotas) >= 40
    assert ("get", "/api/v1/eu") in rotas and ("post", "/api/v1/importacoes") in rotas


def test_toda_rota_fora_da_lista_publica_exige_sessao(app):
    assert _rotas_sem_sessao(app) == []


def test_rotas_publicas_respondem_sem_sessao(cliente_anonimo):
    assert cliente_anonimo.get(f"{V1}/acesso/estado").status_code == 200
    r = cliente_anonimo.post(f"{V1}/sessao", json={"login": "ninguem", "senha": "x" * 10})
    assert assert_problema(r, 401)["type"].endswith(":credenciais_invalidas")


def test_rota_nova_sem_dependencia_e_detectada(app):
    esquecido = APIRouter(prefix=V1)

    @esquecido.get("/rota-esquecida")
    def rota_esquecida() -> dict[str, str]:
        return {"ok": "sim"}

    @esquecido.post("/rota-oculta", include_in_schema=False)
    def rota_oculta() -> dict[str, str]:
        return {"ok": "sim"}

    app.include_router(esquecido)
    app.openapi_schema = None
    assert _rotas_sem_sessao(app) == [
        ("get", "/api/v1/rota-esquecida"),
        ("post", "/api/v1/rota-oculta"),
    ]


def test_estaticos_do_site_continuam_publicos(tmp_path, config):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>shell</title>", encoding="utf-8")
    app = criar_app(
        replace(config, frontend_dir=dist), ia=ClassificadorFalso(), senhas=senhas_rapidas()
    )
    with TestClient(app, base_url=BASE) as c:
        for caminho in ("/", "/entrar", "/transacoes"):
            r = c.get(caminho)
            assert r.status_code == 200 and "shell" in r.text
        assert_problema(c.get(f"{V1}/saude"), 401)
