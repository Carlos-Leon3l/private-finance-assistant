"""Resumo mensal (RF-08) e desfazer importacao (RF-10). Somente dados falsos de `exemplos/`."""

import json
from datetime import date
from pathlib import Path

import pytest

from assistente.adaptadores.leitores import carregar_perfil, leitores_extrato
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.corrigir_categoria import corrigir_categoria
from assistente.aplicacao.importar_extrato import importar_extrato
from assistente.aplicacao.resumo import desfazer_importacao, resumo_do_mes
from assistente.portas.repositorio import FiltroTransacoes, NaoEncontrado

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


def _importar(banco, conteudo=OFX):
    return importar_extrato(banco, banco.fila, conteudo, "ofx", leitores_extrato(), "Conta Exemplo")


def _por_id(banco):
    linhas, _ = banco.transacoes.listar(FiltroTransacoes(por_pagina=200))
    return sorted(linhas, key=lambda t: t.id)


def _id(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


@pytest.fixture
def categorizado(banco):
    """OFX importado e cada transacao corrigida para a `categoria_esperada`."""
    _importar(banco)
    esperadas = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"]
    linhas = _por_id(banco)
    assert len(linhas) == len(esperadas)
    for t, esp in zip(linhas, esperadas, strict=True):
        assert (t.data.isoformat(), t.descricao, t.valor_centavos) == (
            esp["data"],
            esp["descricao"],
            esp["valor_centavos"],
        )
        corrigir_categoria(banco, t.id, _id(banco, esp["categoria_esperada"]), criar_regra=False)
    return banco


@pytest.mark.parametrize("mes", ["2026-10", "2026-11"])
def test_resumo_bate_com_esperado(categorizado, mes):
    esp = ESPERADO["meses"][mes]
    r = resumo_do_mes(categorizado, mes).resumo

    assert r.mes == mes
    assert r.entradas == esp["entradas_centavos"]
    assert r.saidas == esp["saidas_centavos"]
    assert r.neutras == esp["neutras_centavos"]
    assert r.saldo_mes == esp["saldo_mes_centavos"]
    assert r.no_vermelho is esp["no_vermelho"]
    assert {c.nome: c.total_centavos for c in r.por_categoria} == esp["por_categoria"]
    assert r.sem_categoria.quantidade == 0
    assert r.possiveis_duplicatas == 0


def test_outubro_no_vermelho_e_novembro_nao(categorizado):
    assert resumo_do_mes(categorizado, "2026-10").resumo.no_vermelho is True
    assert resumo_do_mes(categorizado, "2026-11").resumo.no_vermelho is False


def test_saldos_informados_por_conta(categorizado):
    ledger = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["saldo_ledger"]
    (outubro,) = resumo_do_mes(categorizado, "2026-10").saldos_informados
    (novembro,) = resumo_do_mes(categorizado, "2026-11").saldos_informados

    assert (outubro.data, outubro.valor_centavos) == (None, None)
    assert outubro.apelido == "Conta Exemplo"
    assert (novembro.data.isoformat(), novembro.valor_centavos) == (
        ledger["data"],
        ledger["valor_centavos"],
    )
    assert resumo_do_mes(categorizado, "2027-01").saldos_informados[0].data == date(2026, 11, 26)


def test_estorno_em_compras_reduz_saidas_e_nao_aumenta_entradas(banco):
    _importar(banco)
    antes = resumo_do_mes(banco, "2026-10").resumo
    linhas, _ = banco.transacoes.listar(FiltroTransacoes(busca="ESTORNO"))
    (estorno,) = linhas

    corrigir_categoria(banco, estorno.id, _id(banco, "Compras"), criar_regra=False)
    depois = resumo_do_mes(banco, "2026-10").resumo

    assert depois.saidas == antes.saidas - estorno.valor_centavos
    assert depois.entradas == antes.entradas - estorno.valor_centavos
    assert depois.entradas <= antes.entradas


def test_mes_sem_transacoes_devolve_zeros(banco):
    r = resumo_do_mes(banco, "2025-01")
    assert (r.resumo.entradas, r.resumo.saidas, r.resumo.saldo_mes) == (0, 0, 0)
    assert r.resumo.no_vermelho is False
    assert r.saldos_informados == ()


def test_resumo_conta_possiveis_duplicatas_do_mes(banco):
    _importar(banco)
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    csv = (EXEMPLOS / "extrato_exemplo.csv").read_bytes()
    importar_extrato(banco, banco.fila, csv, "csv", leitores_extrato(perfil), "Conta Exemplo")

    assert resumo_do_mes(banco, "2026-11").resumo.possiveis_duplicatas == 27
    assert resumo_do_mes(banco, "2026-10").resumo.possiveis_duplicatas == 0


def test_mes_invalido(banco):
    with pytest.raises(ValueError):
        resumo_do_mes(banco, "2026-13")


# ------------------------------------------------------------------------- RF-10


def test_desfazer_e_reimportar_recria_as_transacoes(banco):
    primeira = _importar(banco)
    originais = [(t.data, t.descricao, t.valor_centavos) for t in _por_id(banco)]

    assert desfazer_importacao(banco, primeira.id) == 56
    assert _por_id(banco) == []
    assert banco.importacoes.listar_importacoes() == []
    assert banco.saldos.ultimo_saldo_ate(primeira.conta_id, date(2026, 12, 31)) is None

    de_novo = _importar(banco)

    assert (de_novo.ja_importado, de_novo.novas) == (False, 56)
    assert [(t.data, t.descricao, t.valor_centavos) for t in _por_id(banco)] == originais


def test_desfazer_mantem_transacoes_de_outra_importacao(banco):
    a = _importar(banco)
    b = _importar(banco, OFX.replace(b"<DTSERVER>20261126120000", b"<DTSERVER>20261127120000"))
    assert b.duplicadas == 56

    assert desfazer_importacao(banco, a.id) == 0

    linhas = _por_id(banco)
    assert len(linhas) == 56
    assert {t.importacao_id for t in linhas} == {b.id}


def test_desfazer_importacao_inexistente(banco):
    with pytest.raises(NaoEncontrado):
        desfazer_importacao(banco, 99999)
