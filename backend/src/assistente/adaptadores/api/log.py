"""Middleware ASGI de borda: log de acesso proprio, limites de corpo e protecoes locais.

Log (RNF-01): registra SO metodo, rota-template (ex.: `/api/v1/transacoes/{transacao_id}`),
status e duracao em ms. Nunca a query string, valores de parametros de caminho, corpo,
cabecalhos nem nomes de arquivo. Requisicao sem rota conhecida aparece como `<sem_rota>`.

Tambem:
- limita o tamanho do corpo (upload: `LIMITE_UPLOAD` + margem do multipart), recusando
  com 413 pelo `Content-Length` ou, sem ele, assim que o limite e ultrapassado - sem
  continuar lendo o corpo;
- aceita so `Host` local/configurado (protecao contra DNS rebinding) e, em metodos que
  alteram estado, recusa `Origin` de outro host (CSRF de paginas da web) e, quando a
  requisicao traz o cookie de sessao, tambem a falta de `Origin` (403 `origem_ausente`);
  sem cookie (rotas publicas, curl) a falta de `Origin` continua aceita;
- anexa o `Set-Cookie` agendado pela dependencia de sessao em `scope["state"]`
  (reemissao com `Max-Age` renovado ou remocao de cookie invalido);
- transforma excecoes nao tratadas em 500 generico (o texto da excecao nunca sai nem e
  registrado: so a classe);
- adiciona `X-Content-Type-Options: nosniff` e `Cache-Control: no-store` (este so
  quando a resposta nao definiu o proprio `Cache-Control`, ex.: arquivos do site).
"""

import logging
import time
from collections.abc import Iterable
from typing import Any
from urllib.parse import urlsplit

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from assistente.adaptadores.api.erros import resposta_problema

__all__ = [
    "LIMITE_CORPO_PADRAO",
    "LIMITE_UPLOAD",
    "MARGEM_MULTIPART",
    "MiddlewareBorda",
    "ROTA_UPLOAD",
]

_log = logging.getLogger("assistente.api")

LIMITE_UPLOAD = 5 * 1024 * 1024  # RNF-05: 5 MB por arquivo
MARGEM_MULTIPART = 64 * 1024  # cabecalhos do multipart + campos perfil/conta_apelido
LIMITE_CORPO_PADRAO = 256 * 1024  # corpos JSON sao pequenos
ROTA_UPLOAD = "/api/v1/importacoes"
_METODOS_SEGUROS = frozenset({"GET", "HEAD", "OPTIONS"})
_SEM_ROTA = "<sem_rota>"
ESTADO_COOKIE = "assistente_set_cookie"  # mesma chave de `rotas.ESTADO_COOKIE`
_ROTAS_FIXAS = frozenset({"/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"})


class _CorpoGrandeDemais(Exception):
    pass


def _cabecalho(scope: Scope, nome: bytes) -> str | None:
    for chave, valor in scope.get("headers", ()):
        if chave.lower() == nome:
            return valor.decode("latin-1")
    return None


def _host_sem_porta(valor: str) -> str:
    valor = valor.strip().lower()
    if valor.startswith("["):  # IPv6 literal: [::1]:8000
        return valor.split("]", 1)[0] + "]"
    return valor.rsplit(":", 1)[0] if valor.count(":") == 1 else valor


def _rota_template(scope: Scope) -> str:
    rota = scope.get("route")
    caminho = getattr(rota, "path_format", None) or getattr(rota, "path", None)
    if isinstance(caminho, str):
        return caminho
    # Recusada na borda (ex.: 413) antes do roteamento: a rota de upload nao tem parametros.
    caminho = scope.get("path")
    return caminho if caminho == ROTA_UPLOAD or caminho in _ROTAS_FIXAS else _SEM_ROTA


class MiddlewareBorda:
    def __init__(
        self,
        app: ASGIApp,
        hosts_permitidos: Iterable[str],
        *,
        limite_upload: int = LIMITE_UPLOAD,
        limite_corpo: int = LIMITE_CORPO_PADRAO,
        cookie_sessao: str | None = None,
    ) -> None:
        self.app = app
        self._cookie_sessao = cookie_sessao
        hosts = {h.strip().lower() for h in hosts_permitidos if h.strip()}
        self._qualquer_host = "*" in hosts
        self._hosts = hosts - {"*"}
        self._limite_upload = limite_upload
        self._limite_corpo = limite_corpo

    def _host_ok(self, scope: Scope) -> bool:
        if self._qualquer_host:
            return True
        host = _cabecalho(scope, b"host")
        return host is not None and _host_sem_porta(host) in self._hosts

    def _tem_cookie_sessao(self, scope: Scope) -> bool:
        if self._cookie_sessao is None:
            return False
        for chave, valor in scope.get("headers", ()):
            if chave.lower() != b"cookie":
                continue
            for parte in valor.decode("latin-1").split(";"):
                if parte.split("=", 1)[0].strip() == self._cookie_sessao:
                    return True
        return False

    def _origem_ausente(self, scope: Scope) -> bool:
        """Metodo que altera estado, com cookie de sessao e sem `Origin` (RNF-01)."""
        return (
            scope["method"] not in _METODOS_SEGUROS
            and _cabecalho(scope, b"origin") is None
            and self._tem_cookie_sessao(scope)
        )

    def _origem_ok(self, scope: Scope) -> bool:
        if scope["method"] in _METODOS_SEGUROS:
            return True
        origem = _cabecalho(scope, b"origin")
        if origem is None:
            return True  # sem cookie: clientes que nao sao navegador (curl) nao enviam Origin
        host = (urlsplit(origem).hostname or "").lower()
        if self._qualquer_host:
            meu_host = _cabecalho(scope, b"host")
            return meu_host is not None and host == _host_sem_porta(meu_host).strip("[]")
        return host in {h.strip("[]") for h in self._hosts}

    def _limite(self, scope: Scope) -> int:
        if scope["method"] == "POST" and scope.get("path") == ROTA_UPLOAD:
            return self._limite_upload + MARGEM_MULTIPART
        return self._limite_corpo

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        inicio = time.perf_counter()
        estado: dict[str, Any] = {"status": 500, "iniciada": False}
        estado_req = scope.setdefault("state", {})  # compartilhado com `request.state`

        async def enviar(mensagem: Message) -> None:
            if mensagem["type"] == "http.response.start":
                if estado.get("excedeu"):
                    return
                estado["status"] = mensagem["status"]
                estado["iniciada"] = True
                cabecalhos = list(mensagem.get("headers", []))
                cabecalhos.append((b"x-content-type-options", b"nosniff"))
                agendado = estado_req.get(ESTADO_COOKIE) if isinstance(estado_req, dict) else None
                if isinstance(agendado, str) and not any(
                    chave.lower() == b"set-cookie" for chave, _ in cabecalhos
                ):
                    cabecalhos.append((b"set-cookie", agendado.encode("latin-1")))
                if not any(chave.lower() == b"cache-control" for chave, _ in cabecalhos):
                    cabecalhos.append((b"cache-control", b"no-store"))
                mensagem = {**mensagem, "headers": cabecalhos}
            elif estado.get("excedeu"):
                return
            await send(mensagem)

        async def responder(status: int, codigo: str, detalhe: str) -> None:
            resposta = resposta_problema(status, codigo, detalhe)
            await resposta(scope, receive, enviar)

        try:
            if not self._host_ok(scope):
                await responder(400, "host_invalido", "cabecalho host nao permitido")
                return
            if not self._origem_ok(scope):
                await responder(403, "origem_invalida", "origem nao permitida")
                return
            if self._origem_ausente(scope):
                await responder(403, "origem_ausente", "requisicao com sessao sem cabecalho origin")
                return

            limite = self._limite(scope)
            tamanho = _cabecalho(scope, b"content-length")
            if tamanho is not None and tamanho.strip().isdigit() and int(tamanho) > limite:
                await responder(413, "corpo_grande_demais", "corpo da requisicao grande demais")
                return

            lidos = 0

            async def receber() -> Message:
                nonlocal lidos
                mensagem = await receive()
                if mensagem["type"] == "http.request":
                    lidos += len(mensagem.get("body", b""))
                    if lidos > limite:
                        estado["excedeu"] = True
                        raise _CorpoGrandeDemais
                return mensagem

            try:
                await self.app(scope, receber, enviar)
            except _CorpoGrandeDemais:
                pass
            if estado.get("excedeu"):
                estado["excedeu"] = False
                if not estado["iniciada"]:
                    await responder(413, "corpo_grande_demais", "corpo da requisicao grande demais")
        except Exception as erro:  # nunca vaza o texto da excecao
            excedeu = bool(estado.get("excedeu"))
            estado["excedeu"] = False
            if excedeu:
                if not estado["iniciada"]:
                    await responder(413, "corpo_grande_demais", "corpo da requisicao grande demais")
            else:
                _log.error("api: erro_nao_tratado classe=%s", type(erro).__name__)
                if not estado["iniciada"]:
                    await responder(500, "erro_interno", "erro interno")
        finally:
            _log.info(
                "api: metodo=%s rota=%s status=%d duracao_ms=%d",
                scope["method"],
                _rota_template(scope),
                estado["status"],
                int((time.perf_counter() - inicio) * 1000),
            )
