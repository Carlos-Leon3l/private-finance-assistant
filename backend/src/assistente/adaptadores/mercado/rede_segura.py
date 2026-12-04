"""Cliente HTTP seguro dos coletores de mercado (RNF-01, RNF-02).

Regras (SSRF e vazamento):
- so `https`, porta padrao (443), sem credenciais na URL;
- o host precisa resolver SOMENTE para IPs publicos: bloqueia loopback, faixas
  privadas, link-local, reservadas, multicast, `::1` e IPv4 mapeado em IPv6;
- no maximo 3 redirecionamentos, cada destino revalidado pelas mesmas regras;
- corpo lido em streaming, ate 2 MB (ja descomprimido), e timeout de 10 s
  (por operacao e no total da leitura);
- User-Agent generico, sem cookies guardados entre requisicoes, sem proxy do ambiente.

Falhas viram `ErroFonte` com codigo `rede:*`; nunca a mensagem da excecao.

Risco residual conhecido: o httpx resolve o host de novo ao conectar (janela de
DNS rebinding entre a validacao e a conexao). Mitigado pela revalidacao a cada salto
e pelo fato de so codigos de series, tickers e URLs de feeds sairem do PC.
"""

import ipaddress
import socket
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from urllib.parse import urljoin

import httpx

from assistente.portas.mercado import ErroFonte

__all__ = [
    "LIMITE_BYTES",
    "MAX_REDIRECIONAMENTOS",
    "TIMEOUT_SEGUNDOS",
    "USER_AGENT",
    "ClienteSeguro",
    "Resposta",
    "ip_publico",
    "resolver_dns",
]

USER_AGENT = "Mozilla/5.0"
LIMITE_BYTES = 2 * 1024 * 1024
TIMEOUT_SEGUNDOS = 10.0
MAX_REDIRECIONAMENTOS = 3
TAMANHO_MAXIMO_URL = 2000
_REDIRECIONAMENTOS = frozenset({301, 302, 303, 307, 308})

Resolvedor = Callable[[str, int], Sequence[str]]


@dataclass(frozen=True, slots=True)
class Resposta:
    status: int
    corpo: bytes
    url: str


def resolver_dns(host: str, porta: int) -> list[str]:
    """Todos os enderecos do host (IPv4 e IPv6)."""
    infos = socket.getaddrinfo(host, porta, type=socket.SOCK_STREAM)
    return [str(info[4][0]) for info in infos]


def ip_publico(endereco: str) -> bool:
    """True so para IP global e unicast (IPv4 mapeado em IPv6 e avaliado como IPv4)."""
    try:
        ip = ipaddress.ip_address(endereco.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None:
            ip = ip.ipv4_mapped
        elif ip.sixtofour is not None or ip.teredo is not None:
            return False
    return not (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
        or not ip.is_global
    )


class ClienteSeguro:
    """GET seguro. Injete `cliente` (ex.: `httpx.MockTransport`) e `resolvedor` nos testes."""

    def __init__(
        self,
        cliente: httpx.Client | None = None,
        *,
        resolvedor: Resolvedor = resolver_dns,
        limite_bytes: int = LIMITE_BYTES,
        timeout: float = TIMEOUT_SEGUNDOS,
        max_redirecionamentos: int = MAX_REDIRECIONAMENTOS,
        relogio: Callable[[], float] = time.monotonic,
    ) -> None:
        self._proprio = cliente is None
        self._cliente = (
            cliente
            if cliente is not None
            else httpx.Client(
                timeout=httpx.Timeout(timeout),
                follow_redirects=False,
                trust_env=False,
            )
        )
        self._resolvedor = resolvedor
        self._limite = limite_bytes
        self._timeout = timeout
        self._max_redirecionamentos = max_redirecionamentos
        self._relogio = relogio

    def close(self) -> None:
        if self._proprio:
            self._cliente.close()

    def __enter__(self) -> "ClienteSeguro":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    # ------------------------------------------------------------------ validacao

    def validar_url(self, url: str) -> httpx.URL:
        """Valida esquema, porta, credenciais e IPs do host. Falha -> `ErroFonte`."""
        if not isinstance(url, str) or not url.strip() or len(url) > TAMANHO_MAXIMO_URL:
            raise ErroFonte("rede:url_invalida")
        try:
            alvo = httpx.URL(url.strip())
        except (httpx.InvalidURL, ValueError, TypeError):
            raise ErroFonte("rede:url_invalida") from None
        if alvo.scheme != "https":
            raise ErroFonte("rede:esquema_nao_https")
        if not alvo.host:
            raise ErroFonte("rede:url_invalida")
        if alvo.userinfo:
            raise ErroFonte("rede:credenciais_na_url")
        if alvo.port not in (None, 443):
            raise ErroFonte("rede:porta_bloqueada")
        host = alvo.host
        try:
            literal: str | None = str(ipaddress.ip_address(host))
        except ValueError:
            literal = None
        if literal is not None:
            enderecos: Sequence[str] = [literal]
        else:
            try:
                enderecos = self._resolvedor(host, 443)
            except (OSError, UnicodeError, ValueError):
                raise ErroFonte("rede:dns") from None
        if not enderecos:
            raise ErroFonte("rede:dns")
        if not all(ip_publico(e) for e in enderecos):
            raise ErroFonte("rede:ip_bloqueado")
        return alvo

    # ------------------------------------------------------------------ requisicao

    def obter(self, url: str) -> Resposta:
        """GET com redirecionamentos revalidados e corpo limitado."""
        inicio = self._relogio()
        atual = str(self.validar_url(url))
        for _ in range(self._max_redirecionamentos + 1):
            status, corpo, destino = self._um_salto(atual, inicio)
            if destino is None:
                return Resposta(status=status, corpo=corpo, url=atual)
            atual = str(self.validar_url(urljoin(atual, destino)))
        raise ErroFonte("rede:redirecionamentos")

    def _um_salto(self, url: str, inicio: float) -> tuple[int, bytes, str | None]:
        # Sem cookies persistidos: nada identifica o usuario entre requisicoes.
        self._cliente.cookies.clear()
        cabecalhos = {"User-Agent": USER_AGENT, "Accept": "*/*"}
        try:
            with self._cliente.stream(
                "GET",
                url,
                headers=cabecalhos,
                follow_redirects=False,
                timeout=httpx.Timeout(self._timeout),
            ) as resposta:
                if resposta.status_code in _REDIRECIONAMENTOS:
                    destino = resposta.headers.get("location")
                    if not destino:
                        raise ErroFonte("rede:redirecionamento_invalido")
                    return resposta.status_code, b"", destino
                declarado = resposta.headers.get("content-length")
                if declarado is not None and declarado.isdigit():
                    if int(declarado) > self._limite:
                        raise ErroFonte("rede:resposta_grande")
                partes: list[bytes] = []
                total = 0
                for bloco in resposta.iter_bytes():
                    total += len(bloco)
                    if total > self._limite:
                        raise ErroFonte("rede:resposta_grande")
                    if self._relogio() - inicio > self._timeout:
                        raise ErroFonte("rede:timeout")
                    partes.append(bloco)
                return resposta.status_code, b"".join(partes), None
        except ErroFonte:
            raise
        except httpx.TimeoutException:
            raise ErroFonte("rede:timeout") from None
        except (httpx.HTTPError, httpx.InvalidURL, OSError):
            raise ErroFonte("rede:falha") from None
