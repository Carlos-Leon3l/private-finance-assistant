"""Adaptador LM Studio com `httpx.MockTransport` (sem rede). Somente dados falsos."""

import json
import logging

import httpx
import pytest

from assistente.adaptadores.ia.lmstudio import PREFILL_SEM_PENSAMENTO, ClassificadorLMStudio
from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ErroIA, ItemClassificacao, RespostaItem

URL = "http://ia.teste/v1"
SENTINELA = "SENTINELA_RESPOSTA_CRUA_XYZ"

ITENS = [
    ItemClassificacao(id=11, descricao="SUPERMERCADO BOM PRECO", sinal=Sinal.DEBITO),
    ItemClassificacao(id=12, descricao="CRED SALARIO EMPRESA FICTICIA", sinal=Sinal.CREDITO),
]
CATEGORIAS = {
    Sinal.DEBITO: ["Mercado", "Transporte", "Investimentos"],
    Sinal.CREDITO: ["Salário e Renda", "Investimentos"],
}


def _resposta_chat(conteudo: str | None) -> dict:
    return {"choices": [{"message": {"role": "assistant", "content": conteudo}}]}


def _classificador(handler) -> tuple[ClassificadorLMStudio, list[httpx.Request]]:
    pedidos: list[httpx.Request] = []

    def registrar(request: httpx.Request) -> httpx.Response:
        pedidos.append(request)
        return handler(request)

    cliente = httpx.Client(transport=httpx.MockTransport(registrar))
    return ClassificadorLMStudio(URL, "modelo/teste", cliente=cliente), pedidos


def _com_conteudo(conteudo: str | None):
    return _classificador(lambda r: httpx.Response(200, json=_resposta_chat(conteudo)))


def test_corpo_tem_prefill_temperatura_zero_e_categorias():
    ia, pedidos = _com_conteudo('[{"id": 11, "categoria": "Mercado", "confianca": 0.9}]')
    ia.classificar(ITENS, CATEGORIAS)

    (pedido,) = pedidos
    assert pedido.method == "POST"
    assert str(pedido.url) == f"{URL}/chat/completions"
    corpo = json.loads(pedido.content)
    assert corpo["model"] == "modelo/teste"
    assert corpo["temperature"] == 0
    assert corpo["stream"] is False
    assert 0 < corpo["max_tokens"] <= 2048
    mensagens = corpo["messages"]
    assert [m["role"] for m in mensagens] == ["system", "user", "assistant"]
    assert mensagens[-1]["content"] == PREFILL_SEM_PENSAMENTO == "<think>\n\n</think>\n\n"
    assert "JSON" in mensagens[0]["content"]
    usuario = mensagens[1]["content"]
    assert "11 | DEBITO | SUPERMERCADO BOM PRECO" in usuario
    assert "12 | CREDITO | CRED SALARIO EMPRESA FICTICIA" in usuario
    assert "DEBITO: Mercado; Transporte; Investimentos" in usuario
    assert "CREDITO: Salário e Renda; Investimentos" in usuario


def test_max_tokens_cresce_com_o_lote_e_cabe_dez_itens():
    ia, pedidos = _com_conteudo('[{"id": 1, "categoria": "Mercado", "confianca": 1}]')
    um = [ItemClassificacao(1, "A", Sinal.DEBITO)]
    dez = [ItemClassificacao(i, f"LOJA {i}", Sinal.DEBITO) for i in range(1, 11)]
    ia.classificar(um, CATEGORIAS)
    ia.classificar(dez, CATEGORIAS)
    tokens = [json.loads(p.content)["max_tokens"] for p in pedidos]
    assert tokens[0] < tokens[1]
    assert tokens[1] >= 10 * 40


def test_lote_vazio_nao_chama_a_ia():
    ia, pedidos = _com_conteudo("[]")
    assert ia.classificar([], CATEGORIAS) == []
    assert pedidos == []


def test_resposta_simples():
    ia, _ = _com_conteudo(
        '[{"id": 11, "categoria": "Mercado", "confianca": 0.95},'
        ' {"id": 12, "categoria": "Salário e Renda", "confianca": 0.8}]'
    )
    assert ia.classificar(ITENS, CATEGORIAS) == [
        RespostaItem(11, "Mercado", 0.95),
        RespostaItem(12, "Salário e Renda", 0.8),
    ]


@pytest.mark.parametrize(
    "conteudo",
    [
        '<think>\nvou pensar\n</think>\n\n[{"id": 11, "categoria": "Mercado", "confianca": 0.9}]',
        '```json\n[{"id": 11, "categoria": "Mercado", "confianca": 0.9}]\n```',
        '<think>x</think>\n```json\n[{"id": 11, "categoria": "Mercado", "confianca": 0.9}]\n```',
        'pensei demais</think>[{"id": 11, "categoria": "Mercado", "confianca": 0.9}]',
        'Aqui está: [{"id": 11, "categoria": "Mercado", "confianca": 0.9}] Pronto.',
    ],
)
def test_remove_pensamento_e_cercas(conteudo):
    ia, _ = _com_conteudo(conteudo)
    assert ia.classificar(ITENS, CATEGORIAS) == [RespostaItem(11, "Mercado", 0.9)]


def test_parcial_ids_extras_duplicados_e_malformados_sao_descartados():
    ia, _ = _com_conteudo(
        json.dumps(
            [
                {"id": 11, "categoria": "Mercado", "confianca": 0.9},
                {"id": 11, "categoria": "Transporte", "confianca": 0.9},  # duplicado
                {"id": 99, "categoria": "Mercado", "confianca": 0.9},  # nao pedido
                {"id": 12, "categoria": "", "confianca": 0.9},  # categoria vazia
                {"id": True, "categoria": "Mercado", "confianca": 0.9},
                "lixo",
            ]
        )
    )
    assert ia.classificar(ITENS, CATEGORIAS) == [RespostaItem(11, "Mercado", 0.9)]


def test_categoria_fora_da_lista_e_repassada_para_a_aplicacao_validar():
    ia, _ = _com_conteudo('[{"id": 11, "categoria": "Inventada", "confianca": 0.9}]')
    assert ia.classificar(ITENS, CATEGORIAS) == [RespostaItem(11, "Inventada", 0.9)]


def test_confianca_limitada_e_id_texto_aceito():
    ia, _ = _com_conteudo(
        '[{"id": "11", "categoria": " Mercado ", "confianca": 1.7},'
        ' {"id": 12, "categoria": "Salário e Renda", "confianca": -2}]'
    )
    assert ia.classificar(ITENS, CATEGORIAS) == [
        RespostaItem(11, "Mercado", 1.0),
        RespostaItem(12, "Salário e Renda", 0.0),
    ]


def test_so_ids_nao_pedidos_devolve_lista_vazia():
    ia, _ = _com_conteudo('[{"id": 99, "categoria": "Mercado", "confianca": 0.9}]')
    assert ia.classificar(ITENS, CATEGORIAS) == []


def _codigo(handler) -> ErroIA:
    ia, _ = _classificador(handler)
    with pytest.raises(ErroIA) as exc:
        ia.classificar(ITENS, CATEGORIAS)
    return exc.value


def _levanta(excecao):
    def handler(request):
        raise excecao("falha " + SENTINELA, request=request)

    return handler


@pytest.mark.parametrize(
    ("handler", "codigo"),
    [
        (_levanta(httpx.ReadTimeout), "timeout"),
        (_levanta(httpx.ConnectTimeout), "timeout"),
        (_levanta(httpx.ConnectError), "rede"),
        (_levanta(httpx.RemoteProtocolError), "rede"),
        (lambda r: httpx.Response(503, text=SENTINELA), "http_503"),
        (lambda r: httpx.Response(500, json={"error": SENTINELA}), "http_500"),
        (lambda r: httpx.Response(404, text=SENTINELA), "http_404"),
        (lambda r: httpx.Response(200, text=f"<html>{SENTINELA}</html>"), "json_invalido"),
        (lambda r: httpx.Response(200, json={"erro": SENTINELA}), "json_invalido"),
        (lambda r: httpx.Response(200, json={"choices": []}), "resposta_vazia"),
        (lambda r: httpx.Response(200, json=_resposta_chat(None)), "resposta_vazia"),
        (lambda r: httpx.Response(200, json=_resposta_chat("")), "resposta_vazia"),
        (lambda r: httpx.Response(200, json=_resposta_chat("<think>x</think>")), "resposta_vazia"),
        (lambda r: httpx.Response(200, json=_resposta_chat("[]")), "resposta_vazia"),
        (lambda r: httpx.Response(200, json=_resposta_chat(f"[{SENTINELA}")), "json_invalido"),
        (
            lambda r: httpx.Response(200, json=_resposta_chat(f"nao sei {SENTINELA}")),
            "json_invalido",
        ),
        (
            lambda r: httpx.Response(200, json=_resposta_chat(f'{{"id": 11, "x": "{SENTINELA}"}}')),
            "json_invalido",
        ),
        (
            lambda r: httpx.Response(200, json=_resposta_chat(f'["{SENTINELA}", 1]')),
            "json_invalido",
        ),
    ],
)
def test_mapeamento_de_erros_sem_resposta_crua(handler, codigo, caplog):
    caplog.set_level(logging.DEBUG)
    erro = _codigo(handler)
    assert erro.codigo == codigo
    assert str(erro) == codigo
    assert SENTINELA not in repr(erro)
    assert erro.__cause__ is None
    assert erro.__context__ is None or erro.__suppress_context__  # sem cadeia c/ texto cru
    assert SENTINELA not in caplog.text


def test_logs_nao_trazem_descricoes_nem_resposta(caplog):
    caplog.set_level(logging.DEBUG)
    ia, _ = _com_conteudo(f'[{{"id": 11, "categoria": "Mercado {SENTINELA}", "confianca": 0.9}}]')
    ia.classificar(ITENS, CATEGORIAS)
    assert "itens=2" in caplog.text
    assert SENTINELA not in caplog.text
    assert all(item.descricao not in caplog.text for item in ITENS)


def test_timeout_padrao_de_60s_e_enviado_na_chamada():
    vistos = []

    def handler(request):
        vistos.append(request.extensions["timeout"])
        return httpx.Response(200, json=_resposta_chat('[{"id": 11, "categoria": "M"}]'))

    ia, _ = _classificador(handler)
    assert ia.classificar(ITENS, CATEGORIAS) == [RespostaItem(11, "M", 0.0)]
    assert vistos[0]["read"] == 60.0


@pytest.mark.parametrize(
    ("handler", "esperado"),
    [
        (lambda r: httpx.Response(200, json={"data": [{"id": "modelo/teste"}]}), True),
        (lambda r: httpx.Response(500), False),
        (_levanta(httpx.ConnectError), False),
        (_levanta(httpx.ReadTimeout), False),
    ],
)
def test_esta_online(handler, esperado):
    ia, pedidos = _classificador(handler)
    assert ia.esta_online() is esperado
    (pedido,) = pedidos
    assert pedido.method == "GET"
    assert str(pedido.url) == f"{URL}/models"
    assert pedido.extensions["timeout"]["read"] == 3.0


def test_url_com_barra_final_e_cliente_proprio_fechado():
    ia = ClassificadorLMStudio(URL + "/", "m")
    assert ia._url == URL
    with ia:
        pass
    assert ia._cliente.is_closed


@pytest.mark.parametrize(
    "entrada",
    [
        {"id": "²", "categoria": "Mercado", "confianca": 0.9},
        {"id": "١", "categoria": "Mercado", "confianca": 0.9},
        {"id": "9" * 5000, "categoria": "Mercado", "confianca": 0.9},
        {"id": 1, "categoria": "Mercado", "confianca": 10**400},
    ],
)
def test_item_malformado_e_descartado_sem_crash(entrada):
    from assistente.adaptadores.ia.lmstudio import _converter_item

    assert _converter_item(entrada) is None


CHAVE = "sk-CHAVE_FALSA_NAO_LOGAR_123"


def _com_chave(handler, chave: str | None = CHAVE, prefill: bool = True):
    pedidos: list[httpx.Request] = []

    def registrar(request: httpx.Request) -> httpx.Response:
        pedidos.append(request)
        return handler(request)

    cliente = httpx.Client(transport=httpx.MockTransport(registrar))
    ia = ClassificadorLMStudio(URL, "m", cliente=cliente, chave=chave, prefill=prefill)
    return ia, pedidos


def test_chave_enviada_como_bearer_no_chat_e_no_models():
    ia, pedidos = _com_chave(
        lambda r: httpx.Response(200, json=_resposta_chat('[{"id": 11, "categoria": "M"}]'))
    )
    ia.classificar(ITENS, CATEGORIAS)
    ia.esta_online()
    assert [p.url.path for p in pedidos] == ["/v1/chat/completions", "/v1/models"]
    assert all(p.headers["authorization"] == f"Bearer {CHAVE}" for p in pedidos)


@pytest.mark.parametrize("chave", [None, "", "   "])
def test_sem_chave_nao_envia_authorization(chave):
    ia, pedidos = _com_chave(
        lambda r: httpx.Response(200, json=_resposta_chat('[{"id": 11, "categoria": "M"}]')),
        chave=chave,
    )
    ia.classificar(ITENS, CATEGORIAS)
    ia.esta_online()
    assert all("authorization" not in p.headers for p in pedidos)


@pytest.mark.parametrize(
    "handler",
    [
        lambda r: httpx.Response(401, json={"error": "invalid key"}),
        _levanta(httpx.ConnectError),
        _levanta(httpx.ReadTimeout),
        lambda r: httpx.Response(200, content=b"nao e json"),
    ],
)
def test_chave_nunca_aparece_em_logs_repr_ou_erros(handler, caplog):
    caplog.set_level(logging.DEBUG)
    ia, _ = _com_chave(handler)
    with pytest.raises(ErroIA) as info:
        ia.classificar(ITENS, CATEGORIAS)
    ia.esta_online()
    erro = info.value
    textos = [caplog.text, repr(ia), str(ia), str(erro), repr(erro), repr(erro.__context__)]
    assert all(CHAVE not in t for t in textos)


def test_prefill_desligavel():
    ia, pedidos = _com_chave(
        lambda r: httpx.Response(200, json=_resposta_chat('[{"id": 11, "categoria": "M"}]')),
        prefill=False,
    )
    ia.classificar(ITENS, CATEGORIAS)
    mensagens = json.loads(pedidos[0].content)["messages"]
    assert [m["role"] for m in mensagens] == ["system", "user"]
    assert all(PREFILL_SEM_PENSAMENTO not in m["content"] for m in mensagens)


def test_alias_generico_e_o_mesmo_adaptador():
    from assistente.adaptadores.ia import ClassificadorOpenAICompativel

    assert ClassificadorOpenAICompativel is ClassificadorLMStudio
