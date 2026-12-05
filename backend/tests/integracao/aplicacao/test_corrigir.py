"""Correcao manual vira regra (RF-06). Somente dados falsos."""

from pathlib import Path

import pytest

from assistente.adaptadores.leitores import carregar_perfil, leitores_extrato
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.corrigir_categoria import corrigir_categoria
from assistente.aplicacao.importar_extrato import importar_extrato
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.repositorio import CategoriaInvalida, FiltroTransacoes, NaoEncontrado

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()

LINHAS = [
    ("02/03/2026", "PIX MERCADO BOM PRECO 123", "-R$ 10,00"),
    ("03/03/2026", "PIX MERCADO BOM PRECO 456", "-R$ 20,00"),
    ("04/03/2026", "PIX MERCADO BOM PRECO 789", "R$ 5,00"),
    ("05/03/2026", "PIX ENVIADO 123", "-R$ 1,00"),
    ("06/03/2026", "LIVRARIA FICTICIA", "-R$ 30,00"),
]


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def _csv_bytes(linhas) -> bytes:
    corpo = "".join(f"{d};{desc};{v};R$ 0,00\n" for d, desc, v in linhas)
    return ("Data;Descrição;Valor;Saldo\n" + corpo).encode("utf-8")


@pytest.fixture
def importado(banco):
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    importar_extrato(
        banco, banco.fila, _csv_bytes(LINHAS), "csv", leitores_extrato(perfil), "Conta Teste"
    )
    linhas, _ = banco.transacoes.listar(FiltroTransacoes(por_pagina=200))
    return {(t.descricao, t.sinal): t.id for t in linhas}


def _cat(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


def _tx(banco, tid: int):
    return banco.transacoes.obter(tid)


def test_correcao_cria_regra_com_sinal_e_reaplica(banco, importado):
    mercado = _cat(banco, "Mercado")
    alvo = importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)]
    irma = importado[("PIX MERCADO BOM PRECO 456", Sinal.DEBITO)]
    credito = importado[("PIX MERCADO BOM PRECO 789", Sinal.CREDITO)]

    r = corrigir_categoria(banco, alvo, mercado)

    assert r.regra_criada is True and r.motivo is None
    assert (r.regra.padrao, r.regra.sinal, r.regra.categoria_id) == (
        "MERCADO BOM PRECO",
        Sinal.DEBITO,
        mercado,
    )
    assert r.reaplicadas == 1
    assert (r.transacao.categoria_id, r.transacao.origem, r.transacao.estado) == (
        mercado,
        Origem.USUARIO,
        Estado.CLASSIFICADA,
    )
    t = _tx(banco, irma)
    assert (t.categoria_id, t.origem, t.estado) == (mercado, Origem.REGRA, Estado.CLASSIFICADA)
    # regra de saida nao altera credito com a mesma descricao
    c = _tx(banco, credito)
    assert c.categoria_id is None and c.origem is None


def test_correcao_generica_nao_cria_regra(banco, importado):
    outros = _cat(banco, "Outros")
    r = corrigir_categoria(banco, importado[("PIX ENVIADO 123", Sinal.DEBITO)], outros)

    assert (r.regra_criada, r.motivo, r.reaplicadas, r.regra) == (False, "generica", 0, None)
    assert r.transacao.origem is Origem.USUARIO
    assert banco.regras.listar() == []


def test_criar_regra_false_altera_so_a_transacao(banco, importado):
    mercado = _cat(banco, "Mercado")
    r = corrigir_categoria(
        banco, importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)], mercado, criar_regra=False
    )

    assert (r.regra_criada, r.reaplicadas) == (False, 0)
    assert banco.regras.listar() == []
    assert _tx(banco, importado[("PIX MERCADO BOM PRECO 456", Sinal.DEBITO)]).origem is None


def test_origem_usuario_nunca_e_sobrescrita_por_regra(banco, importado):
    lazer = _cat(banco, "Lazer")
    mercado = _cat(banco, "Mercado")
    irma = importado[("PIX MERCADO BOM PRECO 456", Sinal.DEBITO)]
    corrigir_categoria(banco, irma, lazer, criar_regra=False)

    r = corrigir_categoria(banco, importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)], mercado)

    assert r.reaplicadas == 0
    t = _tx(banco, irma)
    assert (t.categoria_id, t.origem) == (lazer, Origem.USUARIO)


def test_correcao_atualiza_regra_existente_por_padrao_e_sinal(banco, importado):
    mercado = _cat(banco, "Mercado")
    compras = _cat(banco, "Compras")
    alvo = importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)]
    irma = importado[("PIX MERCADO BOM PRECO 456", Sinal.DEBITO)]
    primeira = corrigir_categoria(banco, alvo, mercado)

    segunda = corrigir_categoria(banco, alvo, compras)

    assert segunda.regra.id == primeira.regra.id
    assert segunda.regra.categoria_id == compras
    assert len(banco.regras.listar()) == 1
    assert segunda.reaplicadas == 1
    assert _tx(banco, irma).categoria_id == compras


def test_reaplicacao_conta_apenas_as_alteradas(banco, importado):
    mercado = _cat(banco, "Mercado")
    alvo = importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)]
    corrigir_categoria(banco, alvo, mercado)

    de_novo = corrigir_categoria(banco, alvo, mercado)

    assert de_novo.regra_criada is True
    assert de_novo.reaplicadas == 0


def test_estorno_pode_ir_para_categoria_de_saida(banco):
    importar_extrato(banco, banco.fila, OFX, "ofx", leitores_extrato(), None)
    linhas, _ = banco.transacoes.listar(FiltroTransacoes(busca="ESTORNO"))
    (estorno,) = linhas
    compras = _cat(banco, "Compras")

    r = corrigir_categoria(banco, estorno.id, compras)

    assert r.transacao.sinal is Sinal.CREDITO
    assert (r.transacao.categoria_id, r.transacao.origem) == (compras, Origem.USUARIO)
    assert r.regra.sinal is Sinal.CREDITO


def test_categoria_inativa_ou_inexistente_e_recusada(banco, importado):
    lazer = _cat(banco, "Lazer")
    banco.categorias.desativar(lazer)
    alvo = importado[("LIVRARIA FICTICIA", Sinal.DEBITO)]

    with pytest.raises(CategoriaInvalida):
        corrigir_categoria(banco, alvo, lazer)
    with pytest.raises(NaoEncontrado):
        corrigir_categoria(banco, alvo, 99999)
    with pytest.raises(NaoEncontrado):
        corrigir_categoria(banco, 99999, _cat(banco, "Mercado"))

    t = _tx(banco, alvo)
    assert t.origem is None and banco.regras.listar() == []


def test_reaplicacao_respeita_regra_de_padrao_mais_longo(banco):
    mercado = _cat(banco, "Mercado")
    compras = _cat(banco, "Compras")
    banco.regras.criar("MERCADO BOM PRECO", Sinal.DEBITO, mercado)
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    linhas = [
        ("02/03/2026", "PIX MERCADO BOM PRECO 456", "-R$ 20,00"),
        ("03/03/2026", "MERCADO 55", "-R$ 7,00"),
        ("04/03/2026", "MERCADO 77", "-R$ 8,00"),
    ]
    importar_extrato(
        banco, banco.fila, _csv_bytes(linhas), "csv", leitores_extrato(perfil), "Conta Teste"
    )
    ids = {t.descricao: t.id for t in banco.transacoes.listar(FiltroTransacoes(por_pagina=200))[0]}
    assert _tx(banco, ids["PIX MERCADO BOM PRECO 456"]).origem is Origem.REGRA

    r = corrigir_categoria(banco, ids["MERCADO 55"], compras)

    assert r.regra.padrao == "MERCADO"
    assert r.reaplicadas == 1
    longa = _tx(banco, ids["PIX MERCADO BOM PRECO 456"])
    assert (longa.categoria_id, longa.origem) == (mercado, Origem.REGRA)
    curta = _tx(banco, ids["MERCADO 77"])
    assert (curta.categoria_id, curta.origem) == (compras, Origem.REGRA)

    # a proxima importacao escolhe da mesma forma
    novas = [
        ("05/03/2026", "PIX MERCADO BOM PRECO 999", "-R$ 1,00"),
        ("06/03/2026", "MERCADO 88", "-R$ 2,00"),
    ]
    importar_extrato(
        banco, banco.fila, _csv_bytes(novas), "csv", leitores_extrato(perfil), "Conta Teste"
    )
    por_desc = {
        t.descricao: t.categoria_id
        for t in banco.transacoes.listar(FiltroTransacoes(por_pagina=200))[0]
    }
    assert por_desc["PIX MERCADO BOM PRECO 999"] == mercado
    assert por_desc["MERCADO 88"] == compras


def test_reaplicacao_pula_transacoes_ja_na_mesma_categoria(banco, importado):
    mercado = _cat(banco, "Mercado")
    irma = importado[("PIX MERCADO BOM PRECO 456", Sinal.DEBITO)]
    assert banco.transacoes.atualizar_categoria_condicional(
        irma, mercado, Origem.IA, Estado.CLASSIFICADA, confianca=0.9
    )

    r = corrigir_categoria(banco, importado[("PIX MERCADO BOM PRECO 123", Sinal.DEBITO)], mercado)

    assert (r.regra_criada, r.reaplicadas) == (True, 0)
    t = _tx(banco, irma)
    assert (t.categoria_id, t.origem) == (mercado, Origem.IA)
