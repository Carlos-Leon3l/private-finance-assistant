"""Serve o build do site (pasta com `index.html`) na mesma origem da API (RF-07, RNF-02).

So e registrado quando `ASSISTENTE_FRONTEND_DIR` aponta para uma pasta com `index.html`;
sem isso nada muda na API. Regras:
- a rota e a ULTIMA do roteador e nunca casa com `/api`, `/docs`, `/redoc` nem
  `/openapi.json` (essas continuam com o 404/405 RFC 7807 de sempre);
- arquivo existente dentro da pasta -> servido; caminho sem extensao -> `index.html`
  (fallback SPA); arquivo com extensao inexistente -> 404 RFC 7807;
- sem path traversal: o caminho resolvido (links seguidos) tem de ficar dentro da pasta;
  segmentos ocultos (`.algo`) e `:` (unidade/fluxo alternativo no Windows) sao recusados;
- HTML sai com a CSP do RF-07 e `Cache-Control: no-cache`; `/assets/*` (nomes com hash do
  Vite) com cache longo; o resto `no-cache`. `nosniff` vem do middleware de borda.
"""

import mimetypes
from pathlib import Path

from fastapi import FastAPI, Request
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.responses import FileResponse, Response
from starlette.routing import Match, Route
from starlette.types import Scope

__all__ = ["CSP", "PREFIXOS_RESERVADOS", "registrar"]

CSP = (
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self';"
    " connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
)
PREFIXOS_RESERVADOS = ("/api", "/docs", "/redoc", "/openapi.json")
_CACHE_LONGO = "public, max-age=31536000, immutable"
_SEM_CACHE = "no-cache"
# Tipos fixos: no Windows o `mimetypes` le o registro e pode devolver `text/plain` para .js.
_TIPOS = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".map": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".txt": "text/plain; charset=utf-8",
}


def _reservado(caminho: str) -> bool:
    # Sem diferenciar maiusculas: `/API/v1/...` tambem e da API (404 RFC 7807, nunca o site).
    caminho = caminho.lower()
    return any(caminho == p or caminho.startswith(p + "/") for p in PREFIXOS_RESERVADOS)


class _RotaSite(Route):
    """Rota coringa que se declara "sem casamento" para os prefixos reservados.

    Assim o roteador trata `/api/...` exatamente como sem o site (404/405 RFC 7807).
    """

    def matches(self, scope: Scope) -> tuple[Match, Scope]:
        if scope.get("type") == "http" and _reservado(scope.get("path", "")):
            return Match.NONE, {}
        return super().matches(scope)


def _tipo(arquivo: Path) -> str:
    sufixo = arquivo.suffix.lower()
    if sufixo in _TIPOS:
        return _TIPOS[sufixo]
    return mimetypes.guess_type(arquivo.name)[0] or "application/octet-stream"


def _resolver(base: Path, relativo: str) -> Path | None:
    """Arquivo dentro de `base` correspondente a `relativo`, ou None."""
    partes = [p for p in relativo.replace("\\", "/").split("/") if p]
    # Ponto/espaco no fim viram apelidos do mesmo arquivo no Windows: recusados.
    if any(p.startswith(".") or p.endswith((".", " ")) or ":" in p or "\x00" in p for p in partes):
        return None
    if not partes:
        return None
    try:
        alvo = base.joinpath(*partes).resolve()
        if not alvo.is_relative_to(base) or not alvo.is_file():
            return None
    except (OSError, ValueError):
        return None
    return alvo


def _responder(arquivo: Path, cache: str) -> Response:
    cabecalhos = {"Cache-Control": cache}
    if arquivo.suffix.lower() == ".html":
        cabecalhos["Content-Security-Policy"] = CSP
    return FileResponse(arquivo, media_type=_tipo(arquivo), headers=cabecalhos)


def registrar(app: FastAPI, pasta: Path | None) -> bool:
    """Registra o site se `pasta` tiver `index.html`. Devolve se registrou."""
    if pasta is None:
        return False
    try:
        base = Path(pasta).resolve()
        indice = base / "index.html"
        if not indice.is_file():
            return False
    except OSError:
        return False

    def servir(request: Request) -> Response:
        relativo = request.path_params.get("caminho", "")
        arquivo = _resolver(base, relativo)
        if arquivo is not None:
            longo = arquivo.parent.name == "assets" and arquivo.parent.parent == base
            return _responder(arquivo, _CACHE_LONGO if longo else _SEM_CACHE)
        ultimo = relativo.rstrip("/").rsplit("/", 1)[-1]
        if "." in ultimo:  # parece arquivo (ex.: /assets/x.js): nao devolve HTML no lugar
            raise StarletteHTTPException(status_code=404)
        return _responder(indice, _SEM_CACHE)

    app.router.routes.append(
        _RotaSite("/{caminho:path}", servir, methods=["GET"], include_in_schema=False)
    )
    return True
