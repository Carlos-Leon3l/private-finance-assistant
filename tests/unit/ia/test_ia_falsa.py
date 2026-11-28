"""IA falsa configuravel e tipos da porta. Somente dados falsos."""

import pytest

from assistente.adaptadores.ia.falsa import CATEGORIA_INVENTADA, ClassificadorFalso
from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ClassificadorIA, ErroIA, ItemClassificacao, RespostaItem

ITENS = [
    ItemClassificacao(1, "SUPERMERCADO BOM PRECO", Sinal.DEBITO),
    ItemClassificacao(2, "UBER *TRIP", Sinal.DEBITO),
    ItemClassificacao(3, "CRED SALARIO EMPRESA FICTICIA", Sinal.CREDITO),
]
CATEGORIAS = {
    Sinal.DEBITO: ["Mercado", "Transporte", "Investimentos"],
    Sinal.CREDITO: ["Salário e Renda", "Investimentos"],
}


def test_acerta_por_id_por_descricao_e_padrao():
    ia = ClassificadorFalso("acerta", respostas={1: "Mercado", "UBER *TRIP": "Transporte"})
    assert ia.classificar(ITENS, CATEGORIAS) == [
        RespostaItem(1, "Mercado", 0.9),
        RespostaItem(2, "Transporte", 0.9),
        RespostaItem(3, "Salário e Renda", 0.9),  # primeira permitida do sinal
    ]
    assert ia.esta_online()


def test_registra_chamadas_e_ultima_requisicao():
    ia = ClassificadorFalso()
    assert ia.chamadas == 0 and ia.ultima_requisicao is None
    ia.classificar(ITENS, CATEGORIAS)
    ia.classificar(ITENS[:1], CATEGORIAS)
    assert ia.chamadas == 2
    assert ia.ultima_requisicao.itens == (ITENS[0],)
    assert ia.ultima_requisicao.categorias_por_sinal[Sinal.CREDITO] == (
        "Salário e Renda",
        "Investimentos",
    )


def test_inventa_categoria_fora_da_lista():
    ia = ClassificadorFalso("inventa", confianca=0.99)
    respostas = ia.classificar(ITENS, CATEGORIAS)
    assert [r.id for r in respostas] == [1, 2, 3]
    for r, item in zip(respostas, ITENS, strict=True):
        assert r.categoria == CATEGORIA_INVENTADA
        assert r.categoria not in CATEGORIAS[item.sinal]


def test_parcial_primeiros_certos_e_resto_inventado():
    ia = ClassificadorFalso("parcial", respostas={1: "Mercado", 2: "Transporte"}, n_corretos=2)
    categorias = [r.categoria for r in ia.classificar(ITENS, CATEGORIAS)]
    assert categorias == ["Mercado", "Transporte", CATEGORIA_INVENTADA]


@pytest.mark.parametrize(
    ("modo", "codigo", "online"),
    [
        ("json_invalido", "json_invalido", True),
        ("offline", "rede", False),
        ("timeout", "timeout", True),
    ],
)
def test_modos_de_falha(modo, codigo, online):
    ia = ClassificadorFalso(modo)
    with pytest.raises(ErroIA) as exc:
        ia.classificar(ITENS, CATEGORIAS)
    assert str(exc.value) == codigo
    assert ia.chamadas == 1
    assert ia.esta_online() is online


def test_modo_pode_mudar_entre_chamadas_e_invalido_e_recusado():
    ia = ClassificadorFalso("offline")
    ia.modo = "acerta"
    assert ia.esta_online()
    assert len(ia.classificar(ITENS, CATEGORIAS)) == 3
    with pytest.raises(ValueError):
        ia.modo = "quebrado"
    with pytest.raises(ValueError):
        ClassificadorFalso("quebrado")


def test_falsa_e_lmstudio_cumprem_a_porta():
    from assistente.adaptadores.ia import ClassificadorLMStudio

    def usar(ia: ClassificadorIA) -> bool:
        return callable(ia.classificar) and callable(ia.esta_online)

    assert usar(ClassificadorFalso())
    assert usar(ClassificadorLMStudio("http://ia.teste/v1", "m"))


@pytest.mark.parametrize(
    "codigo", ["timeout", "rede", "json_invalido", "resposta_vazia", "http_503"]
)
def test_erro_ia_str_e_so_o_codigo(codigo):
    erro = ErroIA(codigo)
    assert str(erro) == codigo == erro.codigo
    assert repr(erro) == f"ErroIA({codigo!r})"


@pytest.mark.parametrize("codigo", ["", "outro", "http_", "http_5000", "http_abc", "texto da IA"])
def test_erro_ia_recusa_codigo_desconhecido(codigo):
    with pytest.raises(ValueError) as exc:
        ErroIA(codigo)
    assert str(exc.value) == "codigo de erro de IA desconhecido"


@pytest.mark.parametrize(
    ("bruto", "esperado"), [(1.5, 1.0), (-0.1, 0.0), (0.42, 0.42), (float("nan"), 0.0), (1, 1.0)]
)
def test_resposta_item_limita_confianca(bruto, esperado):
    assert RespostaItem(1, "Mercado", bruto).confianca == esperado
