"""Casos de uso de categorias (RF-04). Somente dados falsos."""

from pathlib import Path

import pytest

from assistente.adaptadores.leitores import leitores_extrato
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.categorias import (
    ativar_categoria,
    criar_categoria,
    desativar_categoria,
    excluir_categoria,
    listar_categorias,
    obter_categoria,
    renomear_categoria,
)
from assistente.aplicacao.corrigir_categoria import corrigir_categoria
from assistente.aplicacao.importar_extrato import importar_extrato
from assistente.dominio.categoria import CATEGORIAS_PADRAO, TipoCategoria
from assistente.dominio.transacao import Sinal
from assistente.portas.repositorio import (
    CategoriaEmUso,
    CategoriaInvalida,
    CategoriaProtegida,
    FiltroTransacoes,
    NaoEncontrado,
    NomeDuplicado,
)

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def _id(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


def test_listar_traz_a_semente_padrao(banco):
    nomes = {c.nome for c in listar_categorias(banco)}
    assert nomes == {s.nome for s in CATEGORIAS_PADRAO}


def test_criar_renomear_desativar_ativar(banco):
    c = criar_categoria(banco, "Pets", "saida")
    assert (c.nome, c.tipo, c.ativa, c.padrao) == ("Pets", TipoCategoria.SAIDA, True, False)

    assert renomear_categoria(banco, c.id, "Animais").nome == "Animais"
    assert desativar_categoria(banco, c.id).ativa is False
    assert c.id not in {x.id for x in listar_categorias(banco)}
    assert c.id in {x.id for x in listar_categorias(banco, incluir_inativas=True)}
    assert ativar_categoria(banco, c.id).ativa is True
    assert obter_categoria(banco, c.id).nome == "Animais"


def test_nome_duplicado_ignora_maiusculas_e_acentos(banco):
    with pytest.raises(NomeDuplicado):
        criar_categoria(banco, "mercado", TipoCategoria.SAIDA)
    with pytest.raises(NomeDuplicado):
        criar_categoria(banco, "SAUDE", TipoCategoria.SAIDA)
    with pytest.raises(NomeDuplicado):
        renomear_categoria(banco, _id(banco, "Lazer"), "Educacao")


def test_tipo_invalido(banco):
    with pytest.raises(CategoriaInvalida):
        criar_categoria(banco, "Nova", "despesa")


def test_categoria_inexistente(banco):
    for operacao in (obter_categoria, ativar_categoria, desativar_categoria, excluir_categoria):
        with pytest.raises(NaoEncontrado):
            operacao(banco, 99999)
    with pytest.raises(NaoEncontrado):
        renomear_categoria(banco, 99999, "X")


def test_protegida_nao_pode_ser_excluida_nem_desativada(banco):
    for nome in ("Outros", "Outras Entradas"):
        cid = _id(banco, nome)
        with pytest.raises(CategoriaProtegida):
            excluir_categoria(banco, cid)
        with pytest.raises(CategoriaProtegida):
            desativar_categoria(banco, cid)
        assert obter_categoria(banco, cid).ativa is True


def test_excluir_categoria_em_uso_exige_mover_para(banco):
    importar_extrato(banco, banco.fila, OFX, "ofx", leitores_extrato(), None)
    lazer = _id(banco, "Lazer")
    compras = _id(banco, "Compras")
    linhas, _ = banco.transacoes.listar(FiltroTransacoes(busca="CINEMA"))
    assert len(linhas) == 2
    corrigir_categoria(banco, linhas[0].id, lazer)  # cria regra e reaplica na outra

    with pytest.raises(CategoriaEmUso) as erro:
        excluir_categoria(banco, lazer)
    assert erro.value.em_uso == 2
    assert obter_categoria(banco, lazer) is not None

    with pytest.raises(CategoriaInvalida):
        excluir_categoria(banco, lazer, mover_para=lazer)

    excluir_categoria(banco, lazer, mover_para=compras)

    assert banco.categorias.obter(lazer) is None
    assert {banco.transacoes.obter(t.id).categoria_id for t in linhas} == {compras}
    (regra,) = banco.regras.listar()
    assert (regra.categoria_id, regra.sinal) == (compras, Sinal.DEBITO)


def test_excluir_categoria_sem_uso(banco):
    c = criar_categoria(banco, "Temporaria", TipoCategoria.NEUTRA)
    excluir_categoria(banco, c.id)
    assert banco.categorias.obter(c.id) is None
