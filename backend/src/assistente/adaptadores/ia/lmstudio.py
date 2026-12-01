"""Adaptador da IA via servidor OpenAI-compativel: LM Studio local (RF-05.2, RNF-04).

Privacidade (RNF-01): nunca registra descricoes nem a resposta crua da IA; os logs
trazem so contagens e duracoes, e os erros so o codigo sanitizado.

Servicos de assinatura (nuvem): `chave` (ASSISTENTE_IA_CHAVE) e enviada como
`Authorization: Bearer <chave>` no `/chat/completions` e no `/models`; ela nunca vai
para logs, `repr` ou mensagens de erro. Com IA na nuvem as descricoes saem do PC.

Prefill: por padrao a ultima mensagem e do assistente com `<think></think>` ja fechado,
truque especifico do Qwen local. Servicos na nuvem podem rejeitar uma mensagem final de
assistant; use `prefill=False` (ASSISTENTE_IA_PREFILL=0) para nao envia-la.
"""

import json
import logging
import re
import time
from collections.abc import Mapping, Sequence
from typing import Any

import httpx

from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ErroIA, ItemClassificacao, RespostaItem

__all__ = ["ClassificadorLMStudio", "ClassificadorOpenAICompativel"]

_log = logging.getLogger(__name__)

# O Qwen3.5 ignora "/no_think" e `chat_template_kwargs`; uma mensagem final do assistente
# com o bloco de pensamento ja fechado faz o modelo responder direto.
PREFILL_SEM_PENSAMENTO = "<think>\n\n</think>\n\n"

PROMPT_SISTEMA = (
    "Você classifica transações de conta corrente de bancos brasileiros. "
    'Responda SOMENTE com um array JSON: [{"id": int, "categoria": str, "confianca": 0..1}], '
    "um objeto por transação, sem texto extra. "
    "Use APENAS os nomes de categoria fornecidos para o sinal da transação, escritos exatamente. "
    "Se não tiver certeza, use confiança baixa."
)

_ROTULO_SINAL = {Sinal.DEBITO: "DEBITO", Sinal.CREDITO: "CREDITO"}
_TOKENS_BASE = 256
_TOKENS_POR_ITEM = 48
_TIMEOUT_ONLINE = 3.0

_RE_PENSAMENTO = re.compile(r"<think>.*?</think>", re.DOTALL | re.IGNORECASE)
_RE_CERCA = re.compile(r"```(?:json)?\s*(.*?)```", re.DOTALL | re.IGNORECASE)


class ClassificadorLMStudio:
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

    def __enter__(self) -> "ClassificadorLMStudio":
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

    def classificar(
        self,
        itens: Sequence[ItemClassificacao],
        categorias_por_sinal: Mapping[Sinal, Sequence[str]],
    ) -> list[RespostaItem]:
        if not itens:
            return []
        inicio = time.perf_counter()
        try:
            corpo = montar_corpo(self._modelo, itens, categorias_por_sinal, prefill=self._prefill)
            conteudo = self._chamar(corpo)
            respostas = interpretar_resposta(conteudo, {item.id for item in itens})
        except ErroIA as erro:
            _log.warning(
                "ia: falha codigo=%s itens=%d duracao_ms=%d",
                erro.codigo,
                len(itens),
                _ms_desde(inicio),
            )
            raise
        _log.info(
            "ia: lote itens=%d respostas=%d duracao_ms=%d",
            len(itens),
            len(respostas),
            _ms_desde(inicio),
        )
        return respostas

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
        return _extrair_conteudo(dados)


# Nome generico: o adaptador serve a qualquer servidor OpenAI-compativel.
ClassificadorOpenAICompativel = ClassificadorLMStudio


def montar_corpo(
    modelo: str,
    itens: Sequence[ItemClassificacao],
    categorias_por_sinal: Mapping[Sinal, Sequence[str]],
    *,
    prefill: bool = True,
) -> dict[str, Any]:
    """Corpo do `/chat/completions`: temperatura 0, prefill opcional e tokens p/ o lote."""
    linhas: list[str] = []
    sinais = sorted({item.sinal for item in itens}, key=list(Sinal).index)
    for sinal in sinais:
        nomes = "; ".join(categorias_por_sinal.get(sinal, ()))
        linhas.append(f"Categorias permitidas para {_ROTULO_SINAL[sinal]}: {nomes}")
    linhas.append("")
    linhas.append("Transações (id | sinal | descrição):")
    for item in itens:
        descricao = " ".join(item.descricao.split())
        linhas.append(f"{item.id} | {_ROTULO_SINAL[item.sinal]} | {descricao}")
    mensagens = [
        {"role": "system", "content": PROMPT_SISTEMA},
        {"role": "user", "content": "\n".join(linhas)},
    ]
    if prefill:
        mensagens.append({"role": "assistant", "content": PREFILL_SEM_PENSAMENTO})
    return {
        "model": modelo,
        "temperature": 0,
        "max_tokens": _TOKENS_BASE + _TOKENS_POR_ITEM * len(itens),
        "stream": False,
        "messages": mensagens,
    }


def _extrair_conteudo(dados: Any) -> str:
    if not isinstance(dados, dict):
        raise ErroIA("json_invalido")
    escolhas = dados.get("choices")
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


def limpar_texto(conteudo: str) -> str:
    """Remove blocos <think>, cercas ```json e texto em volta do array JSON."""
    texto = _RE_PENSAMENTO.sub("", conteudo)
    if "</think>" in texto.lower():  # pensamento sem abertura (prefill): fica o que vem depois
        texto = texto[texto.lower().rfind("</think>") + len("</think>") :]
    cerca = _RE_CERCA.search(texto)
    if cerca:
        texto = cerca.group(1)
    texto = texto.strip()
    inicio, fim = texto.find("["), texto.rfind("]")
    if inicio >= 0 and fim > inicio:
        texto = texto[inicio : fim + 1]
    return texto


def interpretar_resposta(conteudo: str, ids_pedidos: set[int]) -> list[RespostaItem]:
    """Converte o texto da IA em respostas; descarta itens malformados ou de ids nao pedidos."""
    texto = limpar_texto(conteudo)
    if not texto:
        raise ErroIA("resposta_vazia")
    try:
        bruto = json.loads(texto)
    except ValueError:
        raise ErroIA("json_invalido") from None
    if not isinstance(bruto, list):
        raise ErroIA("json_invalido")
    if not bruto:
        raise ErroIA("resposta_vazia")
    respostas: list[RespostaItem] = []
    vistos: set[int] = set()
    bem_formados = 0
    for entrada in bruto:
        resposta = _converter_item(entrada)
        if resposta is None:
            continue
        bem_formados += 1
        if resposta.id in ids_pedidos and resposta.id not in vistos:
            vistos.add(resposta.id)
            respostas.append(resposta)
    if not bem_formados:
        raise ErroIA("json_invalido")
    return respostas


def _converter_item(entrada: Any) -> RespostaItem | None:
    if not isinstance(entrada, dict):
        return None
    id_ = _como_int(entrada.get("id"))
    categoria = entrada.get("categoria")
    if id_ is None or not isinstance(categoria, str) or not categoria.strip():
        return None
    confianca = entrada.get("confianca", 0.0)
    if isinstance(confianca, bool) or not isinstance(confianca, int | float):
        return None
    try:
        return RespostaItem(id=id_, categoria=categoria.strip(), confianca=confianca)
    except (ValueError, OverflowError):  # ex.: confianca int gigante (> 1e308)
        return None


def _como_int(valor: Any) -> int | None:
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor
    texto = valor.strip() if isinstance(valor, str) else ""
    # Apenas digitos ASCII e tamanho limitado: "²", "١" ou strings enormes nao viram crash.
    if texto and len(texto) <= 18 and texto.isascii() and texto.isdigit():
        return int(texto)
    return None


def _ms_desde(inicio: float) -> int:
    return int((time.perf_counter() - inicio) * 1000)
