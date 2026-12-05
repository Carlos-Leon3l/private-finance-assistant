"""Casos de uso de metas (RF-04), apenas valores ficticios."""

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.categorias import definir_investimento
from assistente.aplicacao.orcamentos import definir_orcamento, listar_orcamentos, remover_orcamento
from assistente.portas.repositorio import CategoriaInvalida, NaoEncontrado, OrcamentoInvalido


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def test_ciclo_de_meta(banco):
    m = banco.categorias.obter_por_nome("Mercado").id
    assert definir_orcamento(banco, m, 12345).limite_centavos == 12345
    assert [o.categoria_id for o in listar_orcamentos(banco)] == [m]
    remover_orcamento(banco, m)
    assert listar_orcamentos(banco) == []


@pytest.mark.parametrize("valor", [0, -1, 10**12 + 1, True, 1.5])
def test_limite_invalido(banco, valor):
    m = banco.categorias.obter_por_nome("Mercado").id
    with pytest.raises(OrcamentoInvalido):
        definir_orcamento(banco, m, valor)


def test_meta_em_entrada_ou_inexistente(banco):
    e = banco.categorias.obter_por_nome("Salário e Renda").id
    with pytest.raises(OrcamentoInvalido):
        definir_orcamento(banco, e, 100)
    with pytest.raises(NaoEncontrado):
        definir_orcamento(banco, 999999, 100)


def test_investimento(banco):
    n = banco.categorias.obter_por_nome("Transferências entre Contas").id
    assert definir_investimento(banco, n, True).investimento is True
    m = banco.categorias.obter_por_nome("Mercado").id
    with pytest.raises(CategoriaInvalida):
        definir_investimento(banco, m, True)
    with pytest.raises(NaoEncontrado):
        definir_investimento(banco, 999999, True)
