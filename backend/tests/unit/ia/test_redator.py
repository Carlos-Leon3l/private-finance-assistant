"""Redator do briefing: adaptador OpenAI-compativel (MockTransport) e redator falso. Sem rede."""

import json
import logging

import httpx
import pytest

from assistente.adaptadores.ia.falsa import NUMERO_INVENTADO, RedatorFalso
from assistente.adaptadores.ia.lmstudio import PREFILL_SEM_PENSAMENTO
from assistente.adaptadores.ia.redator_lmstudio import RedatorLMStudio, remover_pensamento
from assistente.portas.ia import ErroIA

URL = "http://ia.teste/v1"
SISTEMA = "instrucao fixa"
FATOS = "Data de referência: 04/12/2026.\n- Selic meta: 15,00% ao ano (03/12/2026)"
SENTINELA = "SENTINELA_RESPOSTA_CRUA_XYZ"


def _redator(handler, **kwargs) -> tuple[RedatorLMStudio, list[httpx.Request]]:
    pedidos: list[httpx.Request] = []

    def registrar(request: httpx.Request) -> httpx.Response:
        pedidos.append(request)
        return handler(request)

    cliente = httpx.Client(transport=httpx.MockTransport(registrar))
    return RedatorLMStudio(URL, "modelo/teste", cliente=cliente, **kwargs), pedidos


def _chat(conteudo):
    return lambda _r: httpx.Response(
        200, json={"choices": [{"message": {"role": "assistant", "content": conteudo}}]}
    )


def test_corpo_tem_sistema_fatos_prefill_e_limite():
    redator, pedidos = _redator(_chat('{"frases": ["Selic em 15,00%."]}'))
    assert redator.redigir(SISTEMA, FATOS, 400) == '{"frases": ["Selic em 15,00%."]}'
    (pedido,) = pedidos
    assert str(pedido.url) == f"{URL}/chat/completions"
    assert "authorization" not in pedido.headers
    corpo = json.loads(pedido.content)
    assert corpo["model"] == "modelo/teste"
    assert corpo["temperature"] == 0
    assert corpo["max_tokens"] == 400
    assert corpo["stream"] is False
    assert [m["role"] for m in corpo["messages"]] == ["system", "user", "assistant"]
    assert corpo["messages"][0]["content"] == SISTEMA
    assert corpo["messages"][1]["content"] == FATOS
    assert corpo["messages"][2]["content"] == PREFILL_SEM_PENSAMENTO


def test_nuvem_com_chave_e_sem_prefill():
    redator, pedidos = _redator(_chat('{"frases": ["a"]}'), chave="chave-ficticia", prefill=False)
    redator.redigir(SISTEMA, FATOS, 100)
    (pedido,) = pedidos
    assert pedido.headers["authorization"] == "Bearer chave-ficticia"
    assert [m["role"] for m in json.loads(pedido.content)["messages"]] == ["system", "user"]
    assert "chave-ficticia" not in repr(redator)


def test_remove_bloco_de_pensamento():
    redator, _ = _redator(_chat('<think>rascunho 99</think>\n{"frases": ["ok"]}'))
    assert redator.redigir(SISTEMA, FATOS, 100) == '{"frases": ["ok"]}'
    assert remover_pensamento('rascunho</think> {"frases": []}') == '{"frases": []}'


@pytest.mark.parametrize(
    ("handler", "codigo"),
    [
        (lambda _r: httpx.Response(503), "http_503"),
        (lambda _r: httpx.Response(200, content=b"nao e json"), "json_invalido"),
        (lambda _r: httpx.Response(200, json={"choices": []}), "resposta_vazia"),
        (_chat("<think>so pensou</think>   "), "resposta_vazia"),
    ],
)
def test_erros_viram_codigo_fixo(handler, codigo, caplog):
    caplog.set_level(logging.DEBUG)
    redator, _ = _redator(handler)
    with pytest.raises(ErroIA) as erro:
        redator.redigir(SISTEMA, FATOS, 100)
    assert erro.value.codigo == codigo
    assert "Selic" not in caplog.text


def test_timeout_e_rede():
    def lento(request):
        raise httpx.ReadTimeout("lento", request=request)

    def caiu(request):
        raise httpx.ConnectError("recusada", request=request)

    with pytest.raises(ErroIA, match="timeout"):
        _redator(lento)[0].redigir(SISTEMA, FATOS, 100)
    with pytest.raises(ErroIA, match="rede"):
        _redator(caiu)[0].redigir(SISTEMA, FATOS, 100)


def test_timeout_por_requisicao_e_enviado():
    vistos = []

    def handler(request):
        vistos.append(request.extensions.get("timeout"))
        return _chat('{"frases": ["a"]}')(request)

    cliente = httpx.Client(transport=httpx.MockTransport(handler))
    RedatorLMStudio(URL, "m", timeout=7.5, cliente=cliente).redigir(SISTEMA, FATOS, 10)
    assert vistos and vistos[0]["read"] == 7.5


def test_esta_online():
    assert _redator(lambda _r: httpx.Response(200, json={"data": []}))[0].esta_online()
    assert not _redator(lambda _r: httpx.Response(500))[0].esta_online()

    def caiu(request):
        raise httpx.ConnectError("recusada", request=request)

    assert not _redator(caiu)[0].esta_online()


def test_log_sem_fatos_nem_resposta(caplog):
    caplog.set_level(logging.DEBUG)
    redator, _ = _redator(_chat(SENTINELA))
    redator.redigir(SISTEMA, FATOS, 100)
    assert SENTINELA not in caplog.text
    assert "15,00" not in caplog.text


# ------------------------------------------------------------------ redator falso


def test_redator_falso_modos():
    acerta = RedatorFalso()
    frases = json.loads(acerta.redigir(SISTEMA, FATOS, 100))["frases"]
    assert frases and all(f in FATOS for f in frases)
    assert acerta.chamadas == 1 and acerta.ultimo_pedido.fatos == FATOS

    assert NUMERO_INVENTADO in RedatorFalso("inventa").redigir(SISTEMA, FATOS, 100)
    with pytest.raises(ValueError):
        json.loads(RedatorFalso("json_invalido").redigir(SISTEMA, FATOS, 100))
    offline = RedatorFalso("offline")
    assert not offline.esta_online()
    with pytest.raises(ErroIA, match="rede"):
        offline.redigir(SISTEMA, FATOS, 100)
    with pytest.raises(ErroIA, match="timeout"):
        RedatorFalso("timeout").redigir(SISTEMA, FATOS, 100)
    assert RedatorFalso(resposta="x").redigir(SISTEMA, FATOS, 1) == "x"
    with pytest.raises(ValueError):
        RedatorFalso("outro")  # type: ignore[arg-type]
