"""Seed e CRUD de categorias + regras (RF-04, RF-05.1). Somente dados falsos."""

from datetime import date

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.categoria import CATEGORIAS_PADRAO, TipoCategoria
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.repositorio import (
    CategoriaEmUso,
    CategoriaInvalida,
    CategoriaProtegida,
    NaoEncontrado,
    NomeDuplicado,
    NovaTransacao,
    RegraDuplicada,
)


@pytest.fixture
def caminho(tmp_path):
    return tmp_path / "t.db"


@pytest.fixture
def banco(caminho):
    b = abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def _id(banco, nome: str) -> int:
    categoria = banco.categorias.obter_por_nome(nome)
    assert categoria is not None
    return categoria.id


def _transacao_em(banco, categoria_id: int) -> int:
    conta = banco.contas.obter_ou_criar_conta("001", None, "Conta Teste")
    imp = banco.importacoes.criar_importacao(conta.id, "csv", f"arq-{categoria_id}")
    tid, _ = banco.transacoes.inserir_se_nova(
        NovaTransacao(
            conta_id=conta.id,
            importacao_id=imp.id,
            formato="csv",
            data=date(2026, 1, 10),
            descricao="LOJA FICTICIA",
            descricao_hash="dh",
            descricao_regra="LOJA FICTICIA",
            valor_centavos=-500,
            hash_unico=f"hu-{categoria_id}",
        )
    )
    banco.transacoes.atualizar_categoria(tid, categoria_id, Origem.USUARIO, Estado.CLASSIFICADA)
    return tid


def test_seed_cria_categorias_padrao(banco):
    categorias = banco.categorias.listar()
    assert [c.nome for c in categorias] == [s.nome for s in CATEGORIAS_PADRAO]
    assert all(c.padrao and c.ativa for c in categorias)
    protegidas = {c.nome for c in categorias if c.protegida}
    assert protegidas == {"Outros", "Outras Entradas"}
    tipos = {c.nome: c.tipo for c in categorias}
    assert tipos["Investimentos"] is TipoCategoria.NEUTRA
    assert tipos["Salário e Renda"] is TipoCategoria.ENTRADA


def test_seed_idempotente(caminho, banco):
    assert banco.categorias.semear_padrao() == 0
    banco.fechar()
    with abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1) as outro:
        assert len(outro.categorias.listar(incluir_inativas=True)) == len(CATEGORIAS_PADRAO)


def test_seed_nao_recria_renomeada_nem_excluida(caminho, banco):
    banco.categorias.renomear(_id(banco, "Mercado"), "Supermercado")
    banco.categorias.excluir(_id(banco, "Lazer"))
    banco.fechar()

    with abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1) as reaberto:
        nomes = {c.nome for c in reaberto.categorias.listar(incluir_inativas=True)}
        assert "Supermercado" in nomes
        assert "Mercado" not in nomes
        assert "Lazer" not in nomes
        assert len(nomes) == len(CATEGORIAS_PADRAO) - 1


def test_nome_duplicado_ignora_maiusculas_e_acentos(banco):
    with pytest.raises(NomeDuplicado):
        banco.categorias.criar("  saude ", TipoCategoria.SAIDA)
    with pytest.raises(NomeDuplicado):
        banco.categorias.renomear(_id(banco, "Lazer"), "EDUCAÇAO")
    nova = banco.categorias.criar("Pets", TipoCategoria.SAIDA)
    assert not nova.padrao and nova.ativa and not nova.protegida
    # Renomear para variacao do proprio nome e permitido.
    assert banco.categorias.renomear(nova.id, "PETS").nome == "PETS"


def test_criar_valida_nome_e_tipo(banco):
    with pytest.raises(CategoriaInvalida):
        banco.categorias.criar("   ", TipoCategoria.SAIDA)
    with pytest.raises(CategoriaInvalida):
        banco.categorias.criar("x" * 61, TipoCategoria.SAIDA)
    with pytest.raises(CategoriaInvalida):
        banco.categorias.criar("Algo", "invalido")


def test_obter_por_nome_ignora_acentos(banco):
    assert banco.categorias.obter_por_nome("fatura do cartao").nome == "Fatura do Cartão"
    assert banco.categorias.obter_por_nome("inexistente") is None


def test_desativar_e_ativar(banco):
    lazer = _id(banco, "Lazer")
    assert not banco.categorias.desativar(lazer).ativa
    assert lazer not in {c.id for c in banco.categorias.listar()}
    assert lazer in {c.id for c in banco.categorias.listar(incluir_inativas=True)}
    assert banco.categorias.ativar(lazer).ativa
    with pytest.raises(NaoEncontrado):
        banco.categorias.desativar(9999)


def test_protegida_nao_pode_ser_desativada_nem_excluida(banco):
    outros = _id(banco, "Outros")
    with pytest.raises(CategoriaProtegida):
        banco.categorias.desativar(outros)
    with pytest.raises(CategoriaProtegida):
        banco.categorias.excluir(outros)
    assert banco.categorias.obter(outros).ativa


def test_excluir_em_uso_exige_mover_para(banco):
    mercado = _id(banco, "Mercado")
    compras = _id(banco, "Compras")
    tid = _transacao_em(banco, mercado)
    regra = banco.regras.criar("LOJA FICTICIA", Sinal.DEBITO, mercado)
    assert banco.categorias.contar_em_uso(mercado) == 1

    with pytest.raises(CategoriaEmUso) as erro:
        banco.categorias.excluir(mercado)
    assert erro.value.em_uso == 1
    with pytest.raises(CategoriaInvalida):
        banco.categorias.excluir(mercado, mover_para=mercado)
    with pytest.raises(CategoriaInvalida):
        banco.categorias.excluir(mercado, mover_para=9999)

    banco.categorias.excluir(mercado, mover_para=compras)
    assert banco.categorias.obter(mercado) is None
    assert banco.transacoes.obter(tid).categoria_id == compras
    assert banco.regras.obter(regra.id).categoria_id == compras


def test_excluir_sem_uso_remove_regras(banco):
    lazer = _id(banco, "Lazer")
    regra = banco.regras.criar("CINEMA FICTICIO", Sinal.DEBITO, lazer)
    banco.categorias.excluir(lazer)
    assert banco.regras.obter(regra.id) is None


def test_regras_unicas_por_padrao_e_sinal(banco):
    mercado = _id(banco, "Mercado")
    entradas = _id(banco, "Outras Entradas")
    r1 = banco.regras.criar("MERCADO FICTICIO", Sinal.DEBITO, mercado)
    with pytest.raises(RegraDuplicada):
        banco.regras.criar("MERCADO FICTICIO", Sinal.DEBITO, mercado)
    r2 = banco.regras.criar("MERCADO FICTICIO", Sinal.CREDITO, entradas)
    assert r1.id != r2.id
    with pytest.raises(NaoEncontrado):
        banco.regras.criar("OUTRO", Sinal.DEBITO, 9999)


def test_regra_upsert_e_ativa(banco):
    mercado = _id(banco, "Mercado")
    compras = _id(banco, "Compras")
    r1 = banco.regras.criar("MERCADO FICTICIO", Sinal.DEBITO, mercado)
    banco.regras.definir_ativa(r1.id, False)
    assert banco.regras.listar(apenas_ativas=True) == []

    r2 = banco.regras.criar_ou_atualizar("MERCADO FICTICIO", Sinal.DEBITO, compras)
    assert r2.id == r1.id and r2.categoria_id == compras and r2.ativa
    assert [r.id for r in banco.regras.listar(apenas_ativas=True)] == [r1.id]

    # Regra de categoria inativa nao e aplicada.
    banco.categorias.desativar(compras)
    assert banco.regras.listar(apenas_ativas=True) == []
    assert len(banco.regras.listar()) == 1

    banco.regras.excluir(r1.id)
    assert banco.regras.listar() == []
    with pytest.raises(NaoEncontrado):
        banco.regras.excluir(r1.id)
    with pytest.raises(NaoEncontrado):
        banco.regras.definir_ativa(r1.id, True)
