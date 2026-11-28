from datetime import date
from decimal import Decimal
from itertools import count

import pytest

from assistente.dominio.metricas import calcular_resumo
from assistente.dominio.transacao import Transacao

_ids = count(1)


def _t(valor: int, categoria_id: int | None = None, dia: date = date(2026, 3, 10), **kw):
    return Transacao(
        id=next(_ids),
        conta_id=1,
        data=dia,
        descricao="LANCAMENTO FALSO",
        valor_centavos=valor,
        categoria_id=categoria_id,
        **kw,
    )


def test_mes_vazio_zeros(categorias_por_id):
    r = calcular_resumo([], categorias_por_id, "2026-03")
    assert (r.entradas, r.saidas, r.saldo_mes, r.neutras) == (0, 0, 0, 0)
    assert r.no_vermelho is False
    assert r.por_categoria == ()
    assert (r.sem_categoria.quantidade, r.sem_categoria.saidas, r.sem_categoria.entradas) == (
        0,
        0,
        0,
    )
    assert r.possiveis_duplicatas == 0


def test_estorno_em_compras_reduz_saidas_e_nao_aumenta_entradas(categorias_por_id, id_categoria):
    compras = id_categoria["Compras"]
    salario = id_categoria["Salário e Renda"]
    base = [_t(-50000, compras), _t(300000, salario)]
    sem_estorno = calcular_resumo(base, categorias_por_id, "2026-03")
    com_estorno = calcular_resumo([*base, _t(10000, compras)], categorias_por_id, "2026-03")

    assert sem_estorno.saidas - com_estorno.saidas == 10000
    assert com_estorno.entradas == sem_estorno.entradas == 300000
    linha = next(c for c in com_estorno.por_categoria if c.categoria_id == compras)
    assert (linha.total_centavos, linha.quantidade) == (40000, 2)


def test_investimentos_nao_alteram_saidas_nem_no_vermelho(categorias_por_id, id_categoria):
    base = [_t(-100000, id_categoria["Mercado"]), _t(150000, id_categoria["Salário e Renda"])]
    sem = calcular_resumo(base, categorias_por_id, "2026-03")
    com = calcular_resumo(
        [*base, _t(-200000, id_categoria["Investimentos"])], categorias_por_id, "2026-03"
    )
    assert com.saidas == sem.saidas == 100000
    assert com.entradas == sem.entradas
    assert com.no_vermelho is sem.no_vermelho is False
    assert com.neutras == -200000
    linha = next(c for c in com.por_categoria if c.categoria_id == id_categoria["Investimentos"])
    assert linha.percentual is None


def test_no_vermelho_saidas_maiores(categorias_por_id, id_categoria):
    ts = [_t(-500000, id_categoria["Moradia"]), _t(499999, id_categoria["Salário e Renda"])]
    r = calcular_resumo(ts, categorias_por_id, "2026-03")
    assert (r.saidas, r.entradas, r.saldo_mes) == (500000, 499999, -1)
    assert r.no_vermelho is True


def test_no_vermelho_iguais_e_false(categorias_por_id, id_categoria):
    ts = [_t(-500000, id_categoria["Moradia"]), _t(500000, id_categoria["Salário e Renda"])]
    r = calcular_resumo(ts, categorias_por_id, "2026-03")
    assert r.saldo_mes == 0
    assert r.no_vermelho is False


def test_sem_categoria_entra_nos_totais(categorias_por_id):
    r = calcular_resumo([_t(-1234), _t(-766), _t(5000)], categorias_por_id, "2026-03")
    assert (r.saidas, r.entradas) == (2000, 5000)
    s = r.sem_categoria
    assert (s.quantidade, s.saidas, s.entradas) == (3, 2000, 5000)
    assert r.por_categoria == ()


def test_debito_em_categoria_de_entrada_abate_entradas(categorias_por_id, id_categoria):
    outras = id_categoria["Outras Entradas"]
    r = calcular_resumo([_t(10000, outras), _t(-2500, outras)], categorias_por_id, "2026-03")
    assert (r.entradas, r.saidas) == (7500, 0)


def test_filtra_pelo_mes(categorias_por_id, id_categoria):
    mercado = id_categoria["Mercado"]
    ts = [
        _t(-100, mercado, date(2026, 2, 28)),
        _t(-200, mercado, date(2026, 3, 1)),
        _t(-300, mercado, date(2026, 3, 31)),
        _t(-400, mercado, date(2026, 4, 1)),
        _t(-500, mercado, date(2025, 3, 15)),
    ]
    r = calcular_resumo(ts, categorias_por_id, "2026-03")
    assert r.saidas == 500


def test_por_categoria_percentual_e_ordem(categorias_por_id, id_categoria):
    ts = [
        _t(-10000, id_categoria["Mercado"]),
        _t(-20000, id_categoria["Moradia"]),
        _t(-5000, id_categoria["Moradia"]),
        _t(-5000),  # sem categoria conta no total de saidas
        _t(90000, id_categoria["Salário e Renda"]),
        _t(10000, id_categoria["Outras Entradas"]),
        _t(-3000, id_categoria["Transferências entre Contas"]),
    ]
    r = calcular_resumo(ts, categorias_por_id, "2026-03")
    assert r.saidas == 40000
    assert [(c.nome, c.total_centavos, c.percentual, c.quantidade) for c in r.por_categoria] == [
        ("Moradia", 25000, Decimal("62.50"), 2),
        ("Mercado", 10000, Decimal("25.00"), 1),
        ("Salário e Renda", 90000, Decimal("90.00"), 1),
        ("Outras Entradas", 10000, Decimal("10.00"), 1),
        ("Transferências entre Contas", -3000, None, 1),
    ]


def test_percentual_arredonda_meio_par_com_decimal(categorias_por_id, id_categoria):
    ts = [_t(-1, id_categoria["Mercado"]), _t(-2, id_categoria["Lazer"])]
    r = calcular_resumo(ts, categorias_por_id, "2026-03")
    percentuais = {c.nome: c.percentual for c in r.por_categoria}
    assert percentuais == {"Lazer": Decimal("66.67"), "Mercado": Decimal("33.33")}
    assert all(isinstance(p, Decimal) for p in percentuais.values())


def test_possiveis_duplicatas_do_mes(categorias_por_id):
    ts = [_t(-100, possivel_duplicata=True), _t(-100), _t(-1, dia=date(2026, 4, 1))]
    assert calcular_resumo(ts, categorias_por_id, "2026-03").possiveis_duplicatas == 1


def test_categoria_desconhecida(categorias_por_id):
    with pytest.raises(ValueError):
        calcular_resumo([_t(-100, 999)], categorias_por_id, "2026-03")


@pytest.mark.parametrize(
    "mes", ["2026-3", "2026-13", "2026-00", "26-03", "2026/03", "", "0000-01", "2026-03-01"]
)
def test_mes_invalido(categorias_por_id, mes):
    with pytest.raises(ValueError):
        calcular_resumo([], categorias_por_id, mes)


def test_totais_sao_int(categorias_por_id, id_categoria):
    r = calcular_resumo([_t(-123, id_categoria["Mercado"])], categorias_por_id, "2026-03")
    for valor in (r.entradas, r.saidas, r.saldo_mes, r.neutras):
        assert type(valor) is int
