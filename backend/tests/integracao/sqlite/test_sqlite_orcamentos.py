"""Metas por categoria e flag de investimento no SQLite (apenas valores ficticios)."""

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.portas.repositorio import (
    CategoriaInvalida,
    NaoEncontrado,
    OrcamentoInvalido,
    ViolacaoIntegridade,
)


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def _id(banco, nome):
    return banco.categorias.obter_por_nome(nome).id


def test_seed_marca_investimentos(banco):
    marcadas = [c.nome for c in banco.categorias.listar() if c.investimento]
    assert marcadas == ["Investimentos"]


def test_seed_renomeado_continua_investimento(banco):
    iid = _id(banco, "Investimentos")
    banco.categorias.renomear(iid, "Minha Bolsa")
    assert banco.categorias.obter(iid).investimento is True


def test_definir_listar_trocar_remover(banco):
    m = _id(banco, "Mercado")
    assert banco.orcamentos.listar() == []
    assert banco.orcamentos.definir(m, 50000).limite_centavos == 50000
    assert banco.orcamentos.definir(m, 70000).limite_centavos == 70000
    assert [(o.categoria_id, o.limite_centavos) for o in banco.orcamentos.listar()] == [(m, 70000)]
    banco.orcamentos.remover(m)
    assert banco.orcamentos.listar() == []
    with pytest.raises(NaoEncontrado):
        banco.orcamentos.remover(m)


def test_meta_so_para_saida(banco):
    for nome in ("Salário e Renda", "Investimentos"):
        with pytest.raises(OrcamentoInvalido):
            banco.orcamentos.definir(_id(banco, nome), 100)
    with pytest.raises(NaoEncontrado):
        banco.orcamentos.definir(999999, 100)


def test_limite_invalido(banco):
    m = _id(banco, "Mercado")
    for v in (0, -5):
        with pytest.raises(ViolacaoIntegridade):
            banco.orcamentos.definir(m, v)


def test_investimento_so_em_neutra(banco):
    transf = _id(banco, "Transferências entre Contas")
    assert banco.categorias.definir_investimento(transf, True).investimento is True
    with pytest.raises(CategoriaInvalida):
        banco.categorias.definir_investimento(_id(banco, "Mercado"), True)
    assert banco.categorias.definir_investimento(_id(banco, "Mercado"), False).investimento is False


def test_excluir_remove_meta_e_mover_nao_transfere(banco):
    a = banco.categorias.criar("Pets", "saida")
    b = banco.categorias.criar("Hobby", "saida")
    banco.orcamentos.definir(a.id, 1000)
    banco.categorias.excluir(a.id, mover_para=b.id)
    assert banco.orcamentos.listar() == []
