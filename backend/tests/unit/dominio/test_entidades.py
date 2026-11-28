from datetime import UTC, date

import pytest

from assistente.dominio.categoria import (
    CATEGORIAS_PADRAO,
    Categoria,
    TipoCategoria,
    categoria_compativel,
)
from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Estado, Origem, Sinal, Transacao


def _t(valor: int) -> Transacao:
    return Transacao(id=1, conta_id=1, data=date(2026, 1, 5), descricao="X", valor_centavos=valor)


def test_sinal_da_transacao():
    assert _t(-1).sinal is Sinal.DEBITO
    assert _t(1).sinal is Sinal.CREDITO


def test_transacao_padroes():
    t = _t(-500)
    assert t.estado is Estado.SEM_CATEGORIA
    assert t.categoria_id is None and t.origem is None
    assert t.possivel_duplicata is False


@pytest.mark.parametrize("valor", [1.5, True, "100"])
def test_transacao_rejeita_valor_nao_inteiro(valor):
    with pytest.raises(TypeError):
        _t(valor)


def test_valores_dos_enums():
    assert [s.value for s in Sinal] == ["debito", "credito"]
    assert [t.value for t in TipoCategoria] == ["saida", "entrada", "neutra"]
    assert [e.value for e in Estado] == [
        "sem_categoria",
        "na_fila",
        "classificada",
        "pendente_revisao",
    ]
    assert [o.value for o in Origem] == ["regra", "ia", "usuario"]


def test_categorias_padrao_exatamente_como_spec():
    por_tipo = {
        tipo: [s.nome for s in CATEGORIAS_PADRAO if s.tipo is tipo] for tipo in TipoCategoria
    }
    assert por_tipo[TipoCategoria.SAIDA] == [
        "Mercado",
        "Restaurantes e Delivery",
        "Transporte",
        "Moradia",
        "Contas da Casa",
        "Saúde",
        "Educação",
        "Lazer",
        "Assinaturas",
        "Compras",
        "Impostos e Taxas",
        "Fatura do Cartão",
        "Outros",
    ]
    assert por_tipo[TipoCategoria.ENTRADA] == ["Salário e Renda", "Outras Entradas"]
    assert por_tipo[TipoCategoria.NEUTRA] == ["Transferências entre Contas", "Investimentos"]
    assert {s.nome for s in CATEGORIAS_PADRAO if s.protegida} == {"Outros", "Outras Entradas"}


@pytest.mark.parametrize(
    ("tipo", "sinal", "esperado"),
    [
        (TipoCategoria.SAIDA, Sinal.DEBITO, True),
        (TipoCategoria.SAIDA, Sinal.CREDITO, False),
        (TipoCategoria.ENTRADA, Sinal.CREDITO, True),
        (TipoCategoria.ENTRADA, Sinal.DEBITO, False),
        (TipoCategoria.NEUTRA, Sinal.DEBITO, True),
        (TipoCategoria.NEUTRA, Sinal.CREDITO, True),
    ],
)
def test_categoria_compativel(tipo, sinal, esperado):
    assert categoria_compativel(Categoria(id=1, nome="C", tipo=tipo), sinal) is esperado


def test_regra():
    r = Regra(id=None, padrao="MERCADO BOM PRECO", sinal=Sinal.DEBITO, categoria_id=1)
    assert r.ativa is True


def test_transacao_rejeita_datetime():
    from datetime import datetime

    with pytest.raises(TypeError):
        Transacao(
            id=1,
            conta_id=1,
            data=datetime(2026, 4, 1, 1, 0, tzinfo=UTC),
            descricao="X",
            valor_centavos=-100,
        )
