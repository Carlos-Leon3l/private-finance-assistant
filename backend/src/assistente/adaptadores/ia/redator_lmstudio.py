"""Redator do resumo do dia via servidor OpenAI-compativel (RF-06, RNF-04).

Mesmo servidor e mesma configuracao do classificador (`ASSISTENTE_IA_URL`, `_MODELO`,
`_CHAVE`, `_PREFILL`, `_TIMEOUT`): LM Studio local por padrao, ou IA de assinatura na
nuvem com a chave como `Authorization: Bearer`. So FATOS PUBLICOS (cotacoes, indicadores
e manchetes) sao enviados; nunca dado do usuario.

Privacidade (RNF-01): os logs trazem so duracoes e codigos; nunca os fatos nem a
resposta. Erros sao `ErroIA` com codigo fixo. Toda requisicao tem timeout.
"""

import logging
import time
from typing import Any

import httpx

from assistente.adaptadores.ia.openai_comum import PREFILL_SEM_PENSAMENTO, extrair_conteudo
from assistente.portas.ia import ErroIA

__all__ = ["RedatorLMStudio", "montar_corpo_redacao", "remover_pensamento"]

_log = logging.getLogger(__name__)

_TIMEOUT_ONLINE = 3.0


class RedatorLMStudio:
    def __init__(
        self,
        url: str,
        modelo: str,
        timeout: float = 60.0,
        cliente: httpx.Client | None = None,
        *,
        chave: str | None = None,
        prefill: bool = True,
    ) -> None:
        self._url = url.rstrip("/")
        self._modelo = modelo
        self._timeout = timeout
        self._prefill = prefill
        chave = (chave or "").strip()
        self._cabecalhos = {"Authorization": f"Bearer {chave}"} if chave else {}
        self._proprio = cliente is None
        self._cliente = cliente if cliente is not None else httpx.Client()

    def __repr__(self) -> str:  # sem a chave
        return f"{type(self).__name__}(url={self._url!r}, modelo={self._modelo!r})"

    def close(self) -> None:
        if self._proprio:
            self._cliente.close()

    def __enter__(self) -> "RedatorLMStudio":
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def esta_online(self) -> bool:
        try:
            resposta = self._cliente.get(
                f"{self._url}/models", headers=self._cabecalhos, timeout=_TIMEOUT_ONLINE
            )
        except httpx.HTTPError:
            return False
        return resposta.is_success

    def redigir(self, sistema: str, fatos: str, max_tokens: int) -> str:
        inicio = time.perf_counter()
        corpo = montar_corpo_redacao(
            self._modelo, sistema, fatos, max_tokens, prefill=self._prefill
        )
        try:
            conteudo = remover_pensamento(self._chamar(corpo))
            if not conteudo.strip():
                raise ErroIA("resposta_vazia")
        except ErroIA as erro:
            _log.warning(
                "ia: redacao falhou codigo=%s duracao_ms=%d", erro.codigo, _ms_desde(inicio)
            )
            raise
        _log.info("ia: redacao ok duracao_ms=%d", _ms_desde(inicio))
        return conteudo

    def _chamar(self, corpo: dict[str, Any]) -> str:
        try:
            resposta = self._cliente.post(
                f"{self._url}/chat/completions",
                json=corpo,
                headers=self._cabecalhos,
                timeout=self._timeout,
            )
        except httpx.TimeoutException:
            raise ErroIA("timeout") from None
        except httpx.HTTPError:
            raise ErroIA("rede") from None
        if resposta.status_code >= 400:
            raise ErroIA(f"http_{resposta.status_code}")
        try:
            dados = resposta.json()
        except ValueError:
            raise ErroIA("json_invalido") from None
        return extrair_conteudo(dados)


def montar_corpo_redacao(
    modelo: str, sistema: str, fatos: str, max_tokens: int, *, prefill: bool = True
) -> dict[str, Any]:
    """Corpo do `/chat/completions`: temperatura 0 e prefill `<think>` opcional."""
    mensagens = [
        {"role": "system", "content": sistema},
        {"role": "user", "content": fatos},
    ]
    if prefill:
        mensagens.append({"role": "assistant", "content": PREFILL_SEM_PENSAMENTO})
    return {
        "model": modelo,
        "temperature": 0,
        "max_tokens": max_tokens,
        "stream": False,
        "messages": mensagens,
    }


def remover_pensamento(conteudo: str) -> str:
    """Tira o bloco `<think>...</think>` (ou o que vier antes de um `</think>` solto)."""
    texto = conteudo
    marcador = texto.lower().rfind("</think>")
    if marcador >= 0:
        texto = texto[marcador + len("</think>") :]
    return texto.strip()


def _ms_desde(inicio: float) -> int:
    return int((time.perf_counter() - inicio) * 1000)
