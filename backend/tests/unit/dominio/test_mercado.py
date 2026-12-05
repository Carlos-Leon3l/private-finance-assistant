"""Dominio de mercado (RF-01): inteiros e4, variacoes, base 100, IPCA/CDI 12m, drawdown."""

import ast
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import pytest

from assistente.dominio import mercado
from assistente.dominio.mercado import (
    CEM_E4,
    INDICADORES_BCB,
    LinkInvalido,
    Ponto,
    TickerInvalido,
    ValorMercadoInvalido,
    base_100,
    cdi_acumulado_12m,
    drawdown_maximo,
    ipca_12m,
    limpar_serie,
    normalizar_link,
    para_e4,
    serie_bcb,
    serie_yahoo,
    validar_ticker,
    variacao_12m,
    variacao_e4,
    variacao_no_dia,
)


def test_mercado_nao_usa_float():
    arvore = ast.parse(Path(mercado.__file__).read_text(encoding="utf-8"))
    for no in ast.walk(arvore):
        assert not (isinstance(no, ast.Name) and no.id == "float"), "float em mercado.py"
        assert not (isinstance(no, ast.Constant) and isinstance(no.value, float))


# ------------------------------------------------------------------ conversao


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [
        ("5.4321", 54321),
        ("15.00", 150000),
        ("15", 150000),
        (" -0.11 ", -1100),
        ("0.00005", 0),  # meio exato: arredonda para o par
        ("0.00015", 2),
        ("0.00025", 2),
        ("0.000251", 3),
        ("1E+2", 1_000_000),
        (Decimal("128456.78"), 1_284_567_800),
        (7, 70000),
    ],
)
def test_para_e4(entrada, esperado):
    assert para_e4(entrada) == esperado


@pytest.mark.parametrize("entrada", ["", "abc", "1,5", "NaN", "inf", "1.2.3", True, None])
def test_para_e4_rejeita(entrada):
    with pytest.raises(ValorMercadoInvalido) as erro:
        para_e4(entrada)
    assert "abc" not in str(erro.value)


def test_series_e_indicadores():
    assert serie_bcb(432) == "bcb:432"
    assert serie_yahoo("^bvsp") == "yahoo:^BVSP"
    assert [i.serie for i in INDICADORES_BCB] == ["bcb:432", "bcb:4389", "bcb:433", "bcb:1"]
    with pytest.raises(ValueError):
        serie_bcb(0)


# ------------------------------------------------------------------ variacoes


def _serie(*valores: int | None, inicio: date = date(2026, 1, 1)) -> list[Ponto]:
    return [Ponto(inicio + timedelta(days=i), v) for i, v in enumerate(valores)]


def test_variacao_e4():
    assert variacao_e4(1_000_000, 1_100_000) == 100_000  # +10%
    assert variacao_e4(30_000, 20_000) == -333_333  # -33,3333%
    assert variacao_e4(0, 10) is None


def test_variacao_no_dia_pula_lacunas():
    serie = _serie(1_000_000, 1_020_000, None, None)
    assert variacao_no_dia(serie) == 20_000
    assert variacao_no_dia(_serie(1_000_000, None)) is None
    assert variacao_no_dia([]) is None


def test_limpar_serie_ordena_e_tira_lacunas():
    pontos = [Ponto(date(2026, 1, 3), 3), Ponto(date(2026, 1, 1), None), Ponto(date(2026, 1, 2), 2)]
    assert limpar_serie(pontos) == [Ponto(date(2026, 1, 2), 2), Ponto(date(2026, 1, 3), 3)]
    with pytest.raises(TypeError):
        limpar_serie([Ponto(date(2026, 1, 1), 1.5)])  # type: ignore[arg-type]


def test_variacao_12m_usa_ponto_em_ou_antes_de_um_ano():
    pontos = [
        Ponto(date(2025, 1, 30), 900_000),
        Ponto(date(2025, 1, 31), 1_000_000),  # sexta; 01/02/2025 e sabado
        Ponto(date(2025, 6, 2), 1_050_000),
        Ponto(date(2026, 2, 1), None),
        Ponto(date(2026, 1, 31), 1_250_000),
    ]
    assert variacao_12m(pontos) == 250_000
    assert variacao_12m(pontos[2:]) is None  # sem historico de 12 meses


# ------------------------------------------------------------------ base 100


def test_base_100():
    serie = _serie(20_000, None, 30_000, 25_000)
    assert base_100(serie) == [
        Ponto(date(2026, 1, 1), CEM_E4),
        Ponto(date(2026, 1, 3), 1_500_000),
        Ponto(date(2026, 1, 4), 1_250_000),
    ]
    assert base_100(serie, inicio=date(2026, 1, 2)) == [
        Ponto(date(2026, 1, 3), CEM_E4),
        Ponto(date(2026, 1, 4), 833_333),
    ]


@pytest.mark.parametrize("valores", [(), (10_000,), (10_000, None), (0, 10_000)])
def test_base_100_sem_dados(valores):
    assert base_100(_serie(*valores)) == []


# ------------------------------------------------------------------ IPCA


IPCA_MENSAL = ["0.16", "0.42", "0.56", "0.43", "0.26", "0.24"]
IPCA_MENSAL += ["0.26", "-0.11", "0.48", "0.09", "0.18", "0.52"]
# Produto de (1 + v/100) calculado a mao com fracoes exatas:
# 1,0354414703... -> 3,54414703...% -> 35441 em taxa_e4.
IPCA_12M_REFERENCIA = 35441


def _mensal(valores, ano=2025, mes=1):
    pontos = []
    for v in valores:
        pontos.append(Ponto(date(ano, mes, 1), None if v is None else para_e4(v)))
        ano, mes = (ano + 1, 1) if mes == 12 else (ano, mes + 1)
    return pontos


def test_ipca_12m_bate_com_referencia():
    assert ipca_12m(_mensal(IPCA_MENSAL)) == IPCA_12M_REFERENCIA
    assert ipca_12m(_mensal(["0.5"] * 12)) == 61678  # 1,005^12 - 1 = 6,16778...%


def test_ipca_12m_usa_so_os_12_ultimos_e_pula_mes_nao_publicado():
    pontos = _mensal(["9.99", *IPCA_MENSAL, None], ano=2024, mes=12)
    assert ipca_12m(pontos) == IPCA_12M_REFERENCIA


def test_ipca_12m_lacuna_no_meio_nao_vira_zero():
    pontos = _mensal(IPCA_MENSAL)
    sem_marco = [p for p in pontos if p.data.month != 3]
    assert ipca_12m(sem_marco) is None
    assert ipca_12m(pontos[:11]) is None


# ------------------------------------------------------------------ CDI


def _cdi_diario(taxa: str, dias: int, fim: date = date(2026, 12, 31)) -> list[Ponto]:
    """Um ponto antes da janela + `dias` pontos dentro dela (terminando em `fim`)."""
    inicio = date(fim.year - 1, fim.month, fim.day)
    pontos = [Ponto(inicio, para_e4("99"))]  # fora da janela: so prova o historico
    pontos += [Ponto(fim - timedelta(days=i), para_e4(taxa)) for i in range(dias)]
    return pontos


def test_cdi_acumulado_12m_produto_dos_fatores_diarios():
    assert cdi_acumulado_12m(_cdi_diario("10", 252)) == 100_000  # 252 fatores = 1 ano
    assert cdi_acumulado_12m(_cdi_diario("15", 252)) == 150_000
    assert cdi_acumulado_12m(_cdi_diario("10", 126)) == 48_809  # sqrt(1,1) - 1 = 4,88088%
    assert cdi_acumulado_12m(_cdi_diario("0", 252)) == 0


def test_cdi_acumulado_12m_lacunas_e_historico():
    pontos = _cdi_diario("10", 252)
    com_lacunas = pontos + [Ponto(date(2026, 12, 31) - timedelta(days=i), None) for i in (5, 300)]
    assert cdi_acumulado_12m(com_lacunas) == 100_000
    assert cdi_acumulado_12m(pontos[1:]) is None  # historico nao cobre 12 meses
    assert cdi_acumulado_12m(pontos[:1]) is None


# ------------------------------------------------------------------ drawdown


def test_drawdown_maximo():
    serie = _serie(1_000_000, 1_200_000, None, 900_000, 1_300_000, 1_170_000)
    assert drawdown_maximo(serie) == -250_000  # 120 -> 90
    assert drawdown_maximo(_serie(1, 2, 3)) == 0
    assert drawdown_maximo(_serie(1)) is None


# ------------------------------------------------------------------ validacoes


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [("^BVSP", "^BVSP"), ("usdbrl=x", "USDBRL=X"), (" PETR4.SA ", "PETR4.SA"), ("BRK-B", "BRK-B")],
)
def test_validar_ticker(entrada, esperado):
    assert validar_ticker(entrada) == esperado


@pytest.mark.parametrize("entrada", ["", "A" * 16, "PETR 4", "PE/TR", "ÇA", "A;B", None, 3])
def test_validar_ticker_rejeita_sem_ecoar(entrada):
    with pytest.raises(TickerInvalido) as erro:
        validar_ticker(entrada)
    assert "PE/TR" not in str(erro.value)


@pytest.mark.parametrize(
    ("entrada", "esperado"),
    [
        (
            "https://Exemplo.INVALID/a/B?utm_source=x&id=7&UTM_Medium=y#topo",
            "https://exemplo.invalid/a/B?id=7",
        ),
        ("https://exemplo.invalid/a?utm_campaign=z", "https://exemplo.invalid/a"),
        ("http://exemplo.invalid/a?b=1&c=2", "http://exemplo.invalid/a?b=1&c=2"),
        ("HTTPS://exemplo.invalid/#x", "https://exemplo.invalid/"),
    ],
)
def test_normalizar_link(entrada, esperado):
    assert normalizar_link(entrada) == esperado


@pytest.mark.parametrize(
    "entrada", ["", "javascript:alert(1)", "ftp://x/y", "https://", "https://[::1", "x" * 501, 1]
)
def test_normalizar_link_rejeita(entrada):
    with pytest.raises(LinkInvalido):
        normalizar_link(entrada)
