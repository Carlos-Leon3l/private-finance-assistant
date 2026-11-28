import ast
from pathlib import Path

import pytest

from assistente.dominio import dinheiro
from assistente.dominio.dinheiro import ValorInvalido, formatar_brl, parse_brl


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("1.234,56", 123456),
        ("-1.234,56", -123456),
        ("-0,01", -1),
        ("R$ 1.234,56", 123456),
        ("R$1.234,56", 123456),
        ("-R$ 1.234,56", -123456),
        ("R$ -1.234,56", -123456),
        ("r$ 10,00", 1000),
        ("1234,56", 123456),
        ("1234.56", 123456),
        ("0.5", 50),
        ("1.234.567,89", 123456789),
        ("1.234.567", 123456700),
        ("1234", 123400),
        ("0,10", 10),
        ("0,1", 10),
        ("+5,00", 500),
        ("  1.234,56  ", 123456),
        ("R$ 1.234,56", 123456),
        ("\t- R$ 2,50\n", -250),
        ("0,00", 0),
        ("-0,00", 0),
    ],
)
def test_parse_brl_valido(texto, esperado):
    assert parse_brl(texto) == esperado


@pytest.mark.parametrize(
    "texto",
    [
        "1.234,565",  # mais de 2 casas: nunca arredonda
        "0,001",
        "1234.567",  # ponto decimal com 3 casas
        "1.234",  # ambiguo: milhar ou decimal com 3 casas
        "1,234,56",
        "1.23,45",
        "12.34.567,00",
        ",50",
        "",
        "   ",
        "R$",
        "-",
        "--1,00",
        "-R$ -1,00",
        "1e3",
        "abc",
        "1,",
        "1.000,00 R$",
    ],
)
def test_parse_brl_invalido(texto):
    with pytest.raises(ValorInvalido):
        parse_brl(texto)


def test_valor_invalido_e_value_error_e_nao_expoe_valor():
    with pytest.raises(ValueError) as exc:
        parse_brl("9.876,543")
    assert "9.876" not in str(exc.value)


def test_parse_brl_rejeita_nao_str():
    with pytest.raises(TypeError):
        parse_brl(1.5)  # type: ignore[arg-type]


def test_soma_sem_erro_de_ponto_flutuante():
    assert parse_brl("0,10") + parse_brl("0,20") == 30


@pytest.mark.parametrize(
    ("centavos", "esperado"),
    [
        (123456, "R$ 1.234,56"),
        (-1, "-R$ 0,01"),
        (0, "R$ 0,00"),
        (5, "R$ 0,05"),
        (100, "R$ 1,00"),
        (123456789, "R$ 1.234.567,89"),
        (-100000, "-R$ 1.000,00"),
    ],
)
def test_formatar_brl(centavos, esperado):
    assert formatar_brl(centavos) == esperado


@pytest.mark.parametrize("valor", [1.5, True, "100"])
def test_formatar_brl_rejeita_nao_int(valor):
    with pytest.raises(TypeError):
        formatar_brl(valor)


@pytest.mark.parametrize("centavos", [0, 1, -1, 99, 123456, -987654321])
def test_ida_e_volta(centavos):
    assert parse_brl(formatar_brl(centavos)) == centavos


def test_dinheiro_nao_usa_float():
    arvore = ast.parse(Path(dinheiro.__file__).read_text(encoding="utf-8"))
    for no in ast.walk(arvore):
        assert not (isinstance(no, ast.Name) and no.id == "float"), "float em dinheiro.py"
        assert not (isinstance(no, ast.Constant) and isinstance(no.value, float))


@pytest.mark.parametrize("texto", ["١٢٣", "１２３", "１２,３４"])
def test_rejeita_digitos_nao_ascii(texto):
    with pytest.raises(ValorInvalido):
        parse_brl(texto)
