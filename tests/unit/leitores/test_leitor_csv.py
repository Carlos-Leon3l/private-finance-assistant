"""Leitor CSV com perfil (RF-02, RNF-02). Somente dados falsos."""

import json
from dataclasses import replace
from datetime import date
from pathlib import Path

import pytest

from assistente.adaptadores.leitores.csv import LeitorCsv
from assistente.adaptadores.leitores.perfil_csv import PerfilCsv, carregar_perfil
from assistente.portas.leitor_extrato import ExtratoInvalido

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))

PERFIL = PerfilCsv(data="Data", descricao="Descrição", valor="Valor", saldo="Saldo")
PERFIL_DEB_CRED = PerfilCsv(
    data="Data", descricao="Historico", debito="Debito", credito="Credito", encoding="utf-8"
)

CSV_SIMPLES = (
    "Data;Descrição;Valor;Saldo\n"
    "01/11/2026;SALARIO FICTICIO;R$ 1.234,56;R$ 1.234,56\n"
    "02/11/2026;AÇOUGUE FICTICIO;-1.234,56;0,00\n"
    "02/11/2026;CAFE FICTICIO;-12,00;-12,00\n"
)


def ler(texto: str, perfil: PerfilCsv = PERFIL, encoding: str = "utf-8"):
    return LeitorCsv(perfil).ler(texto.encode(encoding))


# ---------- exemplos/ x esperado.json ----------


@pytest.fixture(scope="module")
def extrato_exemplo():
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    return LeitorCsv(perfil).ler((EXEMPLOS / "extrato_exemplo.csv").read_bytes())


def test_exemplo_bate_com_esperado(extrato_exemplo):
    esperado = ESPERADO["arquivos"]["extrato_exemplo.csv"]
    valores = [t.valor_centavos for t in extrato_exemplo.transacoes]
    assert len(extrato_exemplo.transacoes) == esperado["total_transacoes"]
    assert sum(v for v in valores if v > 0) == esperado["soma_creditos_centavos"]
    assert sum(v for v in valores if v < 0) == esperado["soma_debitos_centavos"]
    assert sum(valores) == esperado["soma_liquida_centavos"]
    lidas = [
        (t.data.isoformat(), t.descricao, t.valor_centavos) for t in extrato_exemplo.transacoes
    ]
    assert lidas == [
        (t["data"], t["descricao"], t["valor_centavos"]) for t in esperado["transacoes"]
    ]


def test_exemplo_saldo_ordem_e_sem_conta(extrato_exemplo):
    ledger = ESPERADO["arquivos"]["extrato_exemplo.csv"]["saldo_ledger"]
    (saldo,) = extrato_exemplo.saldos
    assert (saldo.data.isoformat(), saldo.valor_centavos) == (
        ledger["data"],
        ledger["valor_centavos"],
    )
    assert extrato_exemplo.formato == "csv"
    assert extrato_exemplo.banco is None and extrato_exemplo.numero_conta is None
    assert [t.ordem for t in extrato_exemplo.transacoes] == list(range(27))
    assert all(t.fitid is None for t in extrato_exemplo.transacoes)
    assert all(type(t.valor_centavos) is int for t in extrato_exemplo.transacoes)


def test_cafes_identicos_no_mesmo_dia_aparecem_duas_vezes(extrato_exemplo):
    cafes = [
        t
        for t in extrato_exemplo.transacoes
        if t.data == date(2026, 11, 6) and t.descricao == "CAFE DO PONTO"
    ]
    assert [t.valor_centavos for t in cafes] == [-1200, -1200]
    assert cafes[0].ordem != cafes[1].ordem


# ---------- encodings ----------


@pytest.mark.parametrize(
    ("encoding_arquivo", "encoding_perfil"),
    [
        ("utf-8", "utf-8"),
        ("utf-8-sig", "utf-8-sig"),
        ("utf-8-sig", "utf-8"),  # BOM tolerado com utf-8
        ("utf-8", "utf-8-sig"),  # utf-8-sig tambem le sem BOM
        ("latin-1", "latin-1"),
    ],
)
def test_encodings(tmp_path, encoding_arquivo, encoding_perfil):
    arquivo = tmp_path / "extrato.csv"
    arquivo.write_bytes(CSV_SIMPLES.encode(encoding_arquivo))
    extrato = LeitorCsv(replace(PERFIL, encoding=encoding_perfil)).ler(arquivo.read_bytes())
    assert [t.descricao for t in extrato.transacoes] == [
        "SALARIO FICTICIO",
        "AÇOUGUE FICTICIO",
        "CAFE FICTICIO",
    ]
    assert [t.valor_centavos for t in extrato.transacoes] == [123456, -123456, -1200]


def test_utf8_invalido_e_rejeitado():
    with pytest.raises(ExtratoInvalido) as erro:
        ler(CSV_SIMPLES, encoding="latin-1")  # perfil utf-8, arquivo latin-1
    assert "AÇOUGUE" not in str(erro.value)


# ---------- valores, datas, layout ----------


@pytest.mark.parametrize(
    ("bruto", "centavos"),
    [
        ("1.234,56", 123456),
        ("-1.234,56", -123456),
        ("R$ 1.234,56", 123456),
        ("-R$ 1.234,56", -123456),
        ("  R$  12,30 ", 1230),
        ("0,01", 1),
    ],
)
def test_valores_brl(bruto, centavos):
    (t,) = ler(
        f"Data;Descrição;Valor\n01/11/2026;X;{bruto}\n", replace(PERFIL, saldo=None)
    ).transacoes
    assert t.valor_centavos == centavos


def test_decimal_ponto_e_milhar_virgula():
    perfil = replace(PERFIL, saldo=None, separador=",", decimal=".", milhar=",")
    texto = 'Data,Descrição,Valor\n01/11/2026,X,"-1,234.56"\n02/11/2026,Y,10.5\n'
    assert [t.valor_centavos for t in ler(texto, perfil).transacoes] == [-123456, 1050]


def test_datas_iso_e_pular_linhas():
    perfil = replace(PERFIL, formato_data="%Y-%m-%d", pular_linhas=2, separador=",", saldo=None)
    texto = 'Banco Ficticio\nConta xxx\nData,Descrição,Valor\n2026-11-30,X,"1,00"\n'
    extrato = ler(texto, perfil)
    assert extrato.transacoes[0].data == date(2026, 11, 30)


def test_debito_e_credito_em_colunas_separadas():
    texto = (
        "Data;Historico;Debito;Credito\n"
        "01/11/2026;SALARIO FICTICIO;;5.200,00\n"
        "02/11/2026;ALUGUEL FICTICIO;1.400,00;\n"
        "03/11/2026;TARIFA FICTICIA;-9,90;\n"  # sinal no debito e ignorado
        "04/11/2026;AJUSTE;0,00;1,00\n"
    )
    valores = [t.valor_centavos for t in ler(texto, PERFIL_DEB_CRED).transacoes]
    assert valores == [520000, -140000, -990, 100]


def test_debito_e_credito_vazios_e_erro():
    texto = "Data;Historico;Debito;Credito\n01/11/2026;X;;\n"
    with pytest.raises(ExtratoInvalido) as erro:
        ler(texto, PERFIL_DEB_CRED)
    assert (erro.value.linha, erro.value.coluna) == (2, "Debito")


@pytest.mark.parametrize("linha", ["01/11/2026;X;1,00;2,00", "01/11/2026;X;-3,00;3,00"])
def test_debito_e_credito_preenchidos_na_mesma_linha_e_erro(linha):
    texto = "Data;Historico;Debito;Credito\n01/11/2026;OK;;1,00\n" + linha + "\n"
    with pytest.raises(ExtratoInvalido) as erro:
        ler(texto, PERFIL_DEB_CRED)
    assert (erro.value.linha, erro.value.coluna) == (3, "Credito")
    assert "2,00" not in str(erro.value) and "3,00" not in str(erro.value)


def test_sem_cabecalho_por_numero_de_coluna():
    perfil = PerfilCsv(data=1, descricao=3, valor=2, tem_cabecalho=False)
    extrato = ler("01/11/2026;-5,00;PADARIA FICTICIA\n", perfil)
    (t,) = extrato.transacoes
    assert (t.descricao, t.valor_centavos) == ("PADARIA FICTICIA", -500)


def test_cabecalho_com_espacos_maiusculas_e_linhas_vazias():
    texto = "\n DATA ; descrição ;VALOR;Saldo\n\n01/11/2026;X;1,00;1,00\n;;;\n"
    assert len(ler(texto).transacoes) == 1


def test_campo_com_aspas_e_separador():
    texto = 'Data;Descrição;Valor;Saldo\n01/11/2026;"LOJA; FICTICIA";-1,00;\n'
    (t,) = ler(texto).transacoes
    assert t.descricao == "LOJA; FICTICIA"


def test_saldo_e_o_da_data_mais_recente_em_arquivo_decrescente():
    texto = (
        "Data;Descrição;Valor;Saldo\n"
        "03/11/2026;C;-1,00;R$ 97,00\n"
        "03/11/2026;B;-1,00;R$ 98,00\n"
        "02/11/2026;A;-1,00;R$ 99,00\n"
    )
    (saldo,) = ler(texto).saldos
    assert (saldo.data, saldo.valor_centavos) == (date(2026, 11, 3), 9700)


def test_saldo_opcional_e_celula_vazia():
    texto = "Data;Descrição;Valor;Saldo\n01/11/2026;A;-1,00;\n02/11/2026;B;-1,00;\n"
    assert ler(texto).saldos == ()
    assert ler(texto, replace(PERFIL, saldo=None)).saldos == ()


def test_so_cabecalho_nao_tem_transacoes():
    assert ler("Data;Descrição;Valor;Saldo\n").transacoes == ()


# ---------- erros: linha + coluna, sem conteudo ----------


@pytest.mark.parametrize("conteudo", [b"", b"   \n\n", "﻿".encode("utf-8-sig")])
def test_arquivo_vazio(conteudo):
    with pytest.raises(ExtratoInvalido):
        LeitorCsv(replace(PERFIL, encoding="utf-8-sig")).ler(conteudo)


@pytest.mark.parametrize(
    ("linha_ruim", "coluna"),
    [
        ("31/02/2026;LOJA SIGILOSA;-1,00;1,00", "Data"),
        ("2026-11-01;LOJA SIGILOSA;-1,00;1,00", "Data"),
        ("ontem-77;LOJA SIGILOSA;-1,00;1,00", "Data"),
        ("01/11/2026;LOJA SIGILOSA;-1.234,565;1,00", "Valor"),
        ("01/11/2026;LOJA SIGILOSA;doze reais 77;1,00", "Valor"),
        ("01/11/2026;LOJA SIGILOSA;1.234;1,00", "Valor"),
        ("01/11/2026;LOJA SIGILOSA;;1,00", "Valor"),
        ("01/11/2026;LOJA SIGILOSA;-1,00;saldo 77,777", "Saldo"),
        ("01/11/2026;;-1,00;1,00", "Descrição"),
        ("01/11/2026;LOJA SIGILOSA", "Valor"),
    ],
)
def test_linha_invalida_tem_linha_e_coluna_sem_conteudo(linha_ruim, coluna):
    texto = "Data;Descrição;Valor;Saldo\n01/11/2026;OK;1,00;1,00\n" + linha_ruim + "\n"
    with pytest.raises(ExtratoInvalido) as erro:
        ler(texto)
    assert (erro.value.linha, erro.value.coluna) == (3, coluna)
    mensagem = str(erro.value)
    assert "linha 3" in mensagem
    vazado = textos_da_excecao(erro.value)
    for celula in linha_ruim.split(";"):
        if celula and celula != coluna:
            assert celula not in vazado
    assert erro.value.__context__ is None and erro.value.__cause__ is None


def textos_da_excecao(exc: BaseException | None, vistos: set[int] | None = None) -> str:
    """Tudo o que a excecao carrega (str, args, atributos, __context__, __cause__)."""
    vistos = set() if vistos is None else vistos
    if exc is None or id(exc) in vistos:
        return ""
    vistos.add(id(exc))
    partes = [str(exc), repr(exc), *map(repr, exc.args), *map(repr, vars(exc).values())]
    partes.append(textos_da_excecao(exc.__context__, vistos))
    partes.append(textos_da_excecao(exc.__cause__, vistos))
    return "\n".join(partes)


SENTINELA = "SENTINELA7731"
CAB = "Data;Descrição;Valor;Saldo\n"


@pytest.mark.parametrize(
    ("conteudo", "perfil"),
    [
        # UnicodeDecodeError.object = arquivo inteiro
        (f"{CAB}01/11/2026;{SENTINELA} AÇAÍ;1,00;\n".encode("latin-1"), PERFIL),
        # ValueError do strptime cita a celula
        (f"{CAB}{SENTINELA};A;1,00;\n".encode(), PERFIL),
        (f"{CAB}01/11/2026;A;{SENTINELA};\n".encode(), PERFIL),
        (f"{CAB}01/11/2026;A;1,00;{SENTINELA}\n".encode(), PERFIL),
        (f"Data;Historico;Debito;Credito\n01/11/2026;A;{SENTINELA};\n".encode(), PERFIL_DEB_CRED),
        # csv.Error (campo maior que o limite do modulo csv)
        (f'{CAB}01/11/2026;"{SENTINELA}{"A" * 200_000}";1,00;\n'.encode(), PERFIL),
    ],
)
def test_erro_nao_carrega_conteudo_nem_na_cadeia(conteudo, perfil):
    assert SENTINELA.encode() in conteudo
    with pytest.raises(ExtratoInvalido) as erro:
        LeitorCsv(perfil).ler(conteudo)
    assert SENTINELA not in textos_da_excecao(erro.value)
    assert erro.value.__context__ is None and erro.value.__cause__ is None


def test_numero_da_linha_conta_linhas_puladas():
    perfil = replace(PERFIL, pular_linhas=3)
    texto = "x\ny\nz\nData;Descrição;Valor;Saldo\n01/11/2026;A;1,00;\n99/99/2026;B;1,00;\n"
    with pytest.raises(ExtratoInvalido) as erro:
        ler(texto, perfil)
    assert erro.value.linha == 6


def test_coluna_do_perfil_ausente_no_cabecalho():
    with pytest.raises(ExtratoInvalido) as erro:
        ler("Data;Historico;Valor;Saldo\n01/11/2026;X;1,00;1,00\n")
    assert (erro.value.linha, erro.value.coluna) == (1, "Descrição")


def test_csv_com_byte_nulo():
    with pytest.raises(ExtratoInvalido) as erro:
        ler("Data;Descrição;Valor;Saldo\n01/11/2026;A\x00B;1,00;1,00\n")
    assert erro.value.linha == 2


def test_campo_gigante_e_csv_malformado():
    texto = 'Data;Descrição;Valor;Saldo\n01/11/2026;"' + "A" * 200_000 + '";1,00;\n'
    with pytest.raises(ExtratoInvalido) as erro:
        ler(texto)
    assert erro.value.linha == 2
    assert "AAAA" not in str(erro.value)


def test_str_do_erro_formato():
    erro = ExtratoInvalido("valor invalido", linha=7, coluna="Valor")
    assert str(erro) == "valor invalido (linha 7, coluna 'Valor')"
    assert str(ExtratoInvalido("arquivo vazio")) == "arquivo vazio"
