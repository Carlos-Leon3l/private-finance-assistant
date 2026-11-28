import pytest

from assistente.dominio.normalizacao import (
    TERMOS_GENERICOS,
    derivar_padrao_regra,
    normalizar_para_hash_v1,
    normalizar_para_regra,
)

# Vetores CONGELADOS: se algum falhar, a normalizacao v1 mudou e os hashes de
# deduplicacao ja gravados deixam de bater. Nao edite estes vetores; crie uma v2.
VETORES_HASH_V1 = [
    ("Padaria São João", "PADARIA SAO JOAO"),
    ("  pix   enviado\tmaria  ", "PIX ENVIADO MARIA"),
    ("Café Açaí Pão", "CAFE ACAI PAO"),
    ("ÁÉÍÓÚ àèìòù âêô ãõ ç ü", "AEIOU AEIOU AEO AO C U"),
    ("COMPRA CARTAO 12/03 Nº 123", "COMPRA CARTAO 12/03 NO 123"),
    ("linha1\nlinha2\r\nlinha3", "LINHA1 LINHA2 LINHA3"),
    ("uber*trip  sp-br", "UBER*TRIP SP-BR"),
    (" Netflix .com ", "NETFLIX .COM"),
    ("ﬁnanceira", "FINANCEIRA"),
    ("", ""),
]


@pytest.mark.parametrize(("entrada", "saida"), VETORES_HASH_V1)
def test_normalizar_para_hash_v1_vetores_fixos(entrada, saida):
    assert normalizar_para_hash_v1(entrada) == saida


def test_normalizar_para_hash_v1_idempotente():
    for entrada, _ in VETORES_HASH_V1:
        uma = normalizar_para_hash_v1(entrada)
        assert normalizar_para_hash_v1(uma) == uma


@pytest.mark.parametrize(
    ("entrada", "saida"),
    [
        ("PIX MERCADO BOM PRECO 123", "PIX MERCADO BOM PRECO"),
        ("Pix*Mercado 12/03 nº123", "PIX MERCADO NO"),
        ("COMPRA 2024-03-12 PADARIA SÃO JOÃO", "COMPRA PADARIA SAO JOAO"),
        ("UBER *TRIP-SP", "UBER TRIP SP"),
        ("123 456 / 789", ""),
    ],
)
def test_normalizar_para_regra(entrada, saida):
    assert normalizar_para_regra(entrada) == saida


def test_termos_genericos():
    assert TERMOS_GENERICOS == frozenset(
        "PIX TED DOC TRANSF TRANSFERENCIA COMPRA CARTAO DEBITO CREDITO PAGAMENTO PAG "
        "ENVIADO RECEBIDO ELO VISA MASTER".split()
    )


@pytest.mark.parametrize(
    ("descricao", "padrao"),
    [
        ("PIX MERCADO BOM PRECO 123", "MERCADO BOM PRECO"),
        ("PIX MERCADO BOM PRECO 456", "MERCADO BOM PRECO"),
        ("Compra Cartão Débito Visa - Padaria 12/03", "PADARIA"),
        ("TED RECEBIDO SALARIO EMPRESA X", "SALARIO EMPRESA X"),
        ("PIX ENVIADO 123", None),
        ("TRANSFERENCIA PIX 12/03", None),
        ("PAG BOLETO", "BOLETO"),
        ("PIX ABC 99", None),  # sobra "ABC": menos de 4 caracteres
        ("PIX AB CD", "AB CD"),  # 4 letras sem contar espacos
        ("", None),
    ],
)
def test_derivar_padrao_regra(descricao, padrao):
    assert derivar_padrao_regra(descricao) == padrao


def test_padrao_derivado_esta_contido_na_descricao_normalizada():
    padrao = derivar_padrao_regra("PIX MERCADO BOM PRECO 123")
    assert padrao in normalizar_para_regra("PIX MERCADO BOM PRECO 456")


@pytest.mark.parametrize(
    "descricao, padrao",
    [
        ("COMPRA MERCADO DEBITO LOJA 12", "MERCADO"),  # termo generico no meio
        ("PIX FARMACIA CENTRAL CARTAO LOJA", "FARMACIA CENTRAL"),
        ("PIX AB CREDITO CD", None),  # nenhum trecho contiguo com 4+ letras
    ],
)
def test_padrao_e_trecho_contiguo_e_casa_com_a_origem(descricao, padrao):
    derivado = derivar_padrao_regra(descricao)
    assert derivado == padrao
    if derivado is not None:
        assert derivado in normalizar_para_regra(descricao)
