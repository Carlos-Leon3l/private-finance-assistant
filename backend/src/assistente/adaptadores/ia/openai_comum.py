"""Partes comuns dos adaptadores OpenAI-compativeis (classificador e redator)."""

from typing import Any

from assistente.portas.ia import ErroIA

__all__ = ["PREFILL_SEM_PENSAMENTO", "extrair_conteudo"]

# O Qwen3.5 ignora "/no_think" e `chat_template_kwargs`; uma mensagem final do assistente
# com o bloco de pensamento ja fechado faz o modelo responder direto.
PREFILL_SEM_PENSAMENTO = "<think>\n\n</think>\n\n"


def extrair_conteudo(resposta_json: Any) -> str:
    """`choices[0].message.content` da resposta do `/chat/completions`; senao `ErroIA`."""
    if not isinstance(resposta_json, dict):
        raise ErroIA("json_invalido")
    escolhas = resposta_json.get("choices")
    if not isinstance(escolhas, list):
        raise ErroIA("json_invalido")
    if not escolhas:
        raise ErroIA("resposta_vazia")
    primeira = escolhas[0]
    mensagem = primeira.get("message") if isinstance(primeira, dict) else None
    conteudo = mensagem.get("content") if isinstance(mensagem, dict) else None
    if conteudo is None:
        raise ErroIA("resposta_vazia")
    if not isinstance(conteudo, str):
        raise ErroIA("json_invalido")
    return conteudo
