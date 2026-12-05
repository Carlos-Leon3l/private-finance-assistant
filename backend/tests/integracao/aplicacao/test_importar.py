"""Importacao de extratos (RF-01, RF-02, RF-03, RF-05.1). Somente dados falsos de `exemplos/`."""

import json
from datetime import date
from pathlib import Path

import pytest

from assistente.adaptadores.leitores import carregar_perfil, leitores_extrato
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.importar_extrato import (
    ImportacaoInvalida,
    detectar_formato,
    hash_unico_csv,
    importar_extrato,
)
from assistente.dominio.normalizacao import normalizar_para_hash_v1
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.leitor_extrato import ErroLeituraExtrato
from assistente.portas.repositorio import FiltroTransacoes

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()
CSV = (EXEMPLOS / "extrato_exemplo.csv").read_bytes()
APELIDO = "Conta Exemplo"


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


@pytest.fixture
def perfil():
    return carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")


def _ofx(banco, conteudo=OFX, apelido=APELIDO):
    return importar_extrato(banco, banco.fila, conteudo, "extrato.ofx", leitores_extrato(), apelido)


def _csv(banco, perfil, conteudo=CSV, apelido=APELIDO):
    return importar_extrato(banco, banco.fila, conteudo, "csv", leitores_extrato(perfil), apelido)


def _todas(banco):
    linhas, total = banco.transacoes.listar(FiltroTransacoes(por_pagina=200))
    assert total == len(linhas)
    return linhas


def _contagens(banco) -> tuple[int, ...]:
    conn = banco.conexao
    tabelas = (
        "contas",
        "importacoes",
        "transacoes",
        "importacao_transacoes",
        "saldos_informados",
        "tarefas",
        "tarefa_itens",
    )
    return tuple(conn.execute(f"SELECT count(*) FROM {t}").fetchone()[0] for t in tabelas)


def _somas(linhas) -> tuple[int, int]:
    creditos = sum(t.valor_centavos for t in linhas if t.valor_centavos > 0)
    debitos = sum(t.valor_centavos for t in linhas if t.valor_centavos < 0)
    return creditos, debitos


# ------------------------------------------------------------------ RF-01 / RF-02


def test_importar_ofx_bate_com_esperado(banco):
    esp = ESPERADO["arquivos"]["extrato_exemplo.ofx"]
    r = _ofx(banco)

    assert (r.formato, r.ja_importado) == ("ofx", False)
    assert (r.total, r.novas, r.duplicadas) == (esp["total_transacoes"], 56, 0)
    assert (r.possiveis_duplicatas, r.classificadas_por_regra, r.enfileiradas) == (0, 0, 56)

    linhas = _todas(banco)
    assert len(linhas) == esp["total_transacoes"]
    assert _somas(linhas) == (esp["soma_creditos_centavos"], esp["soma_debitos_centavos"])
    assert all(t.estado is Estado.NA_FILA and t.origem is None for t in linhas)
    assert banco.fila.contar_tarefas() == 6  # lotes de ate 10
    assert all(len(t.itens) <= 10 for t in banco.fila.listar_tarefas())

    saldo = banco.saldos.ultimo_saldo_ate(r.conta_id, date(2026, 11, 30))
    ledger = esp["saldo_ledger"]
    assert (saldo.data.isoformat(), saldo.valor_centavos) == (
        ledger["data"],
        ledger["valor_centavos"],
    )
    importacao = banco.importacoes.obter_importacao(r.id)
    assert importacao.contadores.novas == 56 and importacao.contadores.enfileiradas == 56


def test_importar_csv_bate_com_esperado(banco, perfil):
    esp = ESPERADO["arquivos"]["extrato_exemplo.csv"]
    r = _csv(banco, perfil)

    assert (r.formato, r.total, r.novas, r.duplicadas) == ("csv", 27, 27, 0)
    linhas = _todas(banco)
    assert len(linhas) == esp["total_transacoes"]
    assert _somas(linhas) == (esp["soma_creditos_centavos"], esp["soma_debitos_centavos"])
    assert banco.contas.obter_conta(r.conta_id).apelido == APELIDO


def test_detectar_formato():
    assert detectar_formato(OFX) == "ofx"
    assert detectar_formato(CSV) == "csv"
    assert detectar_formato(b"<OFX><BANKMSGSRSV1>") == "ofx"
    assert detectar_formato(CSV, "Extrato.OFX") == "ofx"
    assert detectar_formato(OFX, "csv") == "csv"
    assert detectar_formato(OFX, "arquivo.txt") == "ofx"


# ------------------------------------------------------------------------- RF-03


def test_reimportar_mesmo_arquivo_devolve_resumo_original(banco):
    primeira = _ofx(banco)
    antes = _contagens(banco)

    segunda = _ofx(banco)

    assert segunda.ja_importado is True
    assert segunda.id == primeira.id
    assert (segunda.total, segunda.novas, segunda.enfileiradas) == (56, 56, 56)
    assert _contagens(banco) == antes


def test_mesmo_fitid_em_outro_arquivo_e_duplicada(banco):
    _ofx(banco)
    variante = OFX.replace(b"<DTSERVER>20261126120000", b"<DTSERVER>20261127120000")
    assert variante != OFX

    r = _ofx(banco, variante)

    assert (r.ja_importado, r.novas, r.duplicadas, r.enfileiradas) == (False, 0, 56, 0)
    assert len(_todas(banco)) == 56


def test_reimportar_csv_com_quebra_de_linha_diferente_nao_cria_novas(banco, perfil):
    _csv(banco, perfil)
    variante = CSV.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    assert variante != CSV

    r = _csv(banco, perfil, variante)

    assert (r.ja_importado, r.novas, r.duplicadas) == (False, 0, 27)
    assert len(_todas(banco)) == 27


def test_lancamentos_identicos_no_mesmo_dia_viram_duas_transacoes(banco, perfil):
    _csv(banco, perfil)
    cafes = [t for t in _todas(banco) if t.descricao == "CAFE DO PONTO"]
    assert len(cafes) == 2
    assert {t.data for t in cafes} == {date(2026, 11, 6)}


def test_hash_unico_csv_usa_ordinal_por_ocorrencia(banco, perfil):
    r = _csv(banco, perfil)
    dh = normalizar_para_hash_v1("CAFE DO PONTO")
    esperados = {hash_unico_csv(r.conta_id, "2026-11-06", -1200, dh, n) for n in (1, 2)}
    gravados = {
        linha[0]
        for linha in banco.conexao.execute(
            "SELECT hash_unico FROM transacoes WHERE descricao = 'CAFE DO PONTO'"
        )
    }
    assert gravados == esperados


def test_ofx_depois_csv_do_mesmo_mes_marca_possiveis_duplicatas(banco, perfil):
    ofx = _ofx(banco)
    r = _csv(banco, perfil)

    assert r.conta_id == ofx.conta_id
    assert r.novas == 27
    assert r.possiveis_duplicatas == 27 > 0
    linhas = _todas(banco)
    assert len(linhas) == 56 + 27
    assert all(t.possivel_duplicata for t in linhas if t.formato == "csv")
    assert not any(t.possivel_duplicata for t in linhas if t.formato == "ofx")


# ------------------------------------------------------------------- atomicidade


def test_ofx_corrompido_nao_grava_nada(banco):
    antes = _contagens(banco)
    corrompido = OFX.replace(b"<TRNAMT>-21.90", b"<TRNAMT>abc", 1)
    assert corrompido != OFX

    with pytest.raises(ErroLeituraExtrato):
        _ofx(banco, corrompido)
    with pytest.raises(ErroLeituraExtrato):
        _ofx(banco, OFX[: len(OFX) // 2])

    assert _contagens(banco) == antes


def test_csv_com_linha_invalida_nao_grava_nada(banco, perfil):
    antes = _contagens(banco)
    corrompido = CSV.replace(b"-R$ 24,50", b"-R$ 24,5x", 1)
    assert corrompido != CSV

    with pytest.raises(ErroLeituraExtrato):
        _csv(banco, perfil, corrompido)

    assert _contagens(banco) == antes


def test_falha_no_meio_da_importacao_desfaz_tudo(banco, monkeypatch):
    antes = _contagens(banco)

    def explodir(*_args, **_kwargs):
        raise RuntimeError("falha simulada")

    monkeypatch.setattr(banco.fila, "enfileirar_lote", explodir)
    with pytest.raises(RuntimeError):
        _ofx(banco)

    assert _contagens(banco) == antes


def test_csv_exige_conta_apelido_e_perfil(banco, perfil):
    antes = _contagens(banco)
    with pytest.raises(ImportacaoInvalida):
        _csv(banco, perfil, apelido=None)
    with pytest.raises(ImportacaoInvalida):
        _csv(banco, perfil, apelido="   ")
    with pytest.raises(ImportacaoInvalida):
        _csv(banco, None)
    assert _contagens(banco) == antes


# ------------------------------------------------------------------ regras (RF-05.1)


def _categoria(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


def test_regra_ativa_aplicada_na_importacao_nao_vai_para_fila(banco):
    mercado = _categoria(banco, "Mercado")
    banco.regras.criar("SUPERMERCADO BOM PRECO", Sinal.DEBITO, mercado)
    esperadas = sum(
        1
        for t in ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"]
        if t["descricao"] == "SUPERMERCADO BOM PRECO"
    )

    r = _ofx(banco)

    assert r.classificadas_por_regra == esperadas == 5
    assert r.enfileiradas == 56 - esperadas
    na_fila = banco.fila.ids_em_tarefas_ativas()
    por_regra = [t for t in _todas(banco) if t.origem is Origem.REGRA]
    assert len(por_regra) == esperadas
    for t in por_regra:
        assert t.descricao == "SUPERMERCADO BOM PRECO"
        assert (t.categoria_id, t.estado) == (mercado, Estado.CLASSIFICADA)
        assert t.id not in na_fila


def test_regra_mais_longa_vence_e_respeita_o_sinal(banco):
    lazer = _categoria(banco, "Lazer")
    transporte = _categoria(banco, "Transporte")
    transf = _categoria(banco, "Transferências entre Contas")
    banco.regras.criar("UBER", Sinal.DEBITO, lazer)
    banco.regras.criar("UBER TRIP", Sinal.DEBITO, transporte)
    banco.regras.criar("ENTRE CONTAS PROPRIAS", Sinal.CREDITO, transf)

    _ofx(banco)

    linhas = _todas(banco)
    ubers = [t for t in linhas if t.descricao == "UBER *TRIP"]
    assert ubers and all(t.categoria_id == transporte for t in ubers)
    transferencias = {t.sinal: t for t in linhas if t.descricao == "TRANSF ENTRE CONTAS PROPRIAS"}
    assert transferencias[Sinal.CREDITO].origem is Origem.REGRA
    assert transferencias[Sinal.DEBITO].origem is None  # regra de credito nao toca debito


def test_regra_inativa_ou_de_categoria_inativa_nao_e_aplicada(banco):
    mercado = _categoria(banco, "Mercado")
    lazer = _categoria(banco, "Lazer")
    regra = banco.regras.criar("SUPERMERCADO", Sinal.DEBITO, mercado)
    banco.regras.definir_ativa(regra.id, False)
    banco.regras.criar("CINEMA", Sinal.DEBITO, lazer)
    banco.categorias.desativar(lazer)

    r = _ofx(banco)

    assert r.classificadas_por_regra == 0
    assert r.enfileiradas == 56


def test_ofx_sem_numero_de_conta_exige_apelido(banco):
    sem_numero = OFX.replace(b"<ACCTID>00012345-6", b"<ACCTID>---")
    assert sem_numero != OFX
    antes = _contagens(banco)

    with pytest.raises(ImportacaoInvalida):
        _ofx(banco, sem_numero, apelido=None)
    assert _contagens(banco) == antes

    r = _ofx(banco, sem_numero, apelido="Conta Sem Numero")
    assert r.novas == 56
    assert banco.contas.obter_conta(r.conta_id).apelido == "Conta Sem Numero"


def test_fila_precisa_ser_da_mesma_unidade_de_trabalho(banco, tmp_path):
    outro = abrir_banco(tmp_path / "outro.db", segredo="segredo-de-teste", usuario_id=1)
    try:
        with pytest.raises(ValueError):
            importar_extrato(banco, outro.fila, OFX, "ofx", leitores_extrato(), None)
    finally:
        outro.fechar()
    assert _contagens(banco)[1] == 0

    r = importar_extrato(banco, None, OFX, "ofx", leitores_extrato(), None)
    assert r.enfileiradas == 56
