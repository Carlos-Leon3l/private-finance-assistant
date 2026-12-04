"""Cubo de analise (RF-01/04/07): periodo, somas, investido, parcial/lacuna e metas."""

import random
from collections import defaultdict
from datetime import date
from decimal import Decimal

import pytest

from assistente.dominio.analise import (
    MAX_DIAS,
    DadosMes,
    Periodo,
    PeriodoInvalido,
    calcular_cubo,
    calcular_totais_periodo,
    limite_do_periodo,
)
from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.metricas import AgregadoMes, calcular_resumo
from assistente.dominio.orcamento import Orcamento
from assistente.dominio.transacao import Transacao

CATEGORIAS = {
    1: Categoria(id=1, nome="Mercado", tipo=TipoCategoria.SAIDA),
    2: Categoria(id=2, nome="Salario", tipo=TipoCategoria.ENTRADA),
    3: Categoria(id=3, nome="Transferencias", tipo=TipoCategoria.NEUTRA),
    4: Categoria(id=4, nome="Investimentos", tipo=TipoCategoria.NEUTRA, investimento=True),
    5: Categoria(id=5, nome="Lazer", tipo=TipoCategoria.SAIDA),
}


def _t(i, dia, valor, cat):
    return Transacao(id=i, conta_id=1, data=dia, descricao="LOJA FALSA", valor_centavos=valor,
                     categoria_id=cat)  # fmt: skip


def _dados(transacoes):
    """Agrega como o adaptador SQL: por (mes, categoria, sinal)."""
    meses: dict[str, dict] = defaultdict(lambda: defaultdict(lambda: [0, 0]))
    datas: dict[str, list[date]] = defaultdict(list)
    for t in transacoes:
        mes = t.data.strftime("%Y-%m")
        soma = meses[mes][(t.categoria_id, t.sinal)]
        soma[0] += t.valor_centavos
        soma[1] += 1
        datas[mes].append(t.data)
    return [
        DadosMes(
            mes=mes,
            quantidade=sum(q for _, q in grupos.values()),
            primeira_data=min(datas[mes]),
            ultima_data=max(datas[mes]),
            agregados=tuple(AgregadoMes(c, s, v, q) for (c, s), (v, q) in grupos.items()),
        )
        for mes, grupos in sorted(meses.items())
    ]


# --------------------------------------------------------------------- Periodo


def test_periodo_valida_inversao_e_limite():
    Periodo(date(2026, 1, 1), date(2026, 1, 1))
    with pytest.raises(PeriodoInvalido):
        Periodo(date(2026, 1, 2), date(2026, 1, 1))
    inicio = date(2025, 1, 1)
    Periodo(inicio, date.fromordinal(inicio.toordinal() + MAX_DIAS - 1))
    with pytest.raises(PeriodoInvalido):
        Periodo(inicio, date.fromordinal(inicio.toordinal() + MAX_DIAS))


def test_periodo_lista_todos_os_meses():
    p = Periodo(date(2025, 11, 20), date(2026, 2, 3))
    assert p.meses() == ["2025-11", "2025-12", "2026-01", "2026-02"]


def test_anterior_de_meses_cheios_desloca_por_meses():
    p = Periodo(date(2026, 3, 1), date(2026, 3, 31))
    assert p.anterior() == Periodo(date(2026, 2, 1), date(2026, 2, 28))
    trimestre = Periodo(date(2026, 1, 1), date(2026, 3, 31))
    assert trimestre.anterior() == Periodo(date(2025, 10, 1), date(2025, 12, 31))
    assert trimestre.anterior(2) == Periodo(date(2025, 7, 1), date(2025, 9, 30))
    ano = Periodo(date(2026, 1, 1), date(2026, 12, 31))
    assert ano.anterior() == Periodo(date(2025, 1, 1), date(2025, 12, 31))


def test_anterior_de_intervalo_livre_desloca_por_dias():
    p = Periodo(date(2026, 3, 10), date(2026, 3, 19))  # 10 dias
    assert p.anterior() == Periodo(date(2026, 2, 28), date(2026, 3, 9))
    assert p.anterior(2) == Periodo(date(2026, 2, 18), date(2026, 2, 27))


def test_anterior_fora_do_calendario_e_none():
    assert Periodo(date(1, 1, 1), date(1, 1, 31)).anterior() is None


# ----------------------------------------------------------------------- metas


def test_limite_mes_cheio_e_o_proprio_limite():
    assert limite_do_periodo(30000, Periodo(date(2026, 4, 1), date(2026, 4, 30))) == 30000
    assert limite_do_periodo(30000, Periodo(date(2026, 1, 1), date(2026, 3, 31))) == 90000


def test_limite_proporcional_aos_dias_cobertos():
    # abril tem 30 dias: 10 dias = 1/3
    assert limite_do_periodo(30000, Periodo(date(2026, 4, 1), date(2026, 4, 10))) == 10000
    # 15 abr..14 mai: 16/30 + 14/31 de 31000 -> 16533.33 + 14000
    assert limite_do_periodo(31000, Periodo(date(2026, 4, 15), date(2026, 5, 14))) == 30533


def test_limite_arredonda_meio_par_uma_vez():
    # 5 * 14/28 = 2.5 -> 2 (meio-par)
    assert limite_do_periodo(5, Periodo(date(2026, 2, 1), date(2026, 2, 14))) == 2
    assert limite_do_periodo(7, Periodo(date(2026, 2, 1), date(2026, 2, 14))) == 4  # 3.5 -> 4


# ------------------------------------------------------------------------ cubo


def _cubo(transacoes, periodo, orcamentos=()):
    return calcular_cubo(periodo, _dados(transacoes), CATEGORIAS, orcamentos)


def test_mes_cheio_bate_com_resumo():
    transacoes = [
        _t(1, date(2026, 5, 1), -10000, 1),
        _t(2, date(2026, 5, 31), 2500, 1),  # estorno abate
        _t(3, date(2026, 5, 5), 500000, 2),
        _t(4, date(2026, 5, 6), -20000, 3),
        _t(5, date(2026, 5, 7), -3000, None),
        _t(6, date(2026, 5, 8), 1000, None),
    ]
    cubo = _cubo(transacoes, Periodo(date(2026, 5, 1), date(2026, 5, 31)))
    resumo = calcular_resumo(transacoes, CATEGORIAS, "2026-05")
    assert (cubo.totais.entradas, cubo.totais.saidas, cubo.totais.saldo) == (
        resumo.entradas,
        resumo.saidas,
        resumo.saldo_mes,
    )
    assert cubo.meses[0].neutras == resumo.neutras
    assert [
        (c.categoria_id, c.nome, c.tipo, c.total_centavos, c.percentual, c.quantidade)
        for c in cubo.categorias
    ] == [
        (r.categoria_id, r.nome, r.tipo, r.total_centavos, r.percentual, r.quantidade)
        for r in resumo.por_categoria
    ]
    assert cubo.sem_categoria.quantidade == resumo.sem_categoria.quantidade
    assert (cubo.sem_categoria.saidas, cubo.sem_categoria.entradas) == (3000, 1000)


@pytest.mark.parametrize("semente", range(25))
def test_propriedade_somas_das_celulas(semente):
    sorteio = random.Random(semente)
    transacoes = [
        _t(
            i,
            date(2025, sorteio.randint(1, 12), sorteio.randint(1, 28)),
            sorteio.choice([0, sorteio.randint(-90000, 90000)]),
            sorteio.choice([None, 1, 2, 3, 4, 5]),
        )
        for i in range(sorteio.randint(0, 120))
    ]
    cubo = _cubo(transacoes, Periodo(date(2025, 1, 1), date(2025, 12, 31)))
    assert len(cubo.meses) == 12
    for m in cubo.meses:
        cs = [c for c in cubo.celulas if c.mes == m.mes]
        por_tipo = {t: sum(c.total_centavos for c in cs if c.tipo is t) for t in TipoCategoria}
        assert por_tipo[TipoCategoria.SAIDA] == m.saidas
        assert por_tipo[TipoCategoria.ENTRADA] == m.entradas
        assert por_tipo[TipoCategoria.NEUTRA] == m.neutras
        assert m.saldo == m.entradas - m.saidas
        assert sum(c.quantidade for c in cs) == m.quantidade
    for k in cubo.categorias:
        assert k.total_centavos == sum(
            c.total_centavos for c in cubo.celulas if c.categoria_id == k.categoria_id
        )
    assert cubo.totais.saidas == sum(m.saidas for m in cubo.meses)
    assert cubo.totais.entradas == sum(m.entradas for m in cubo.meses)
    assert cubo.quantidade == len(transacoes)
    # calcular_totais_periodo sobre todos os agregados == totais do cubo
    todos = [a for d in _dados(transacoes) for a in d.agregados]
    assert calcular_totais_periodo(todos, CATEGORIAS) == cubo.totais


def test_investido_com_aplicacao_e_resgate_nao_altera_saldo():
    transacoes = [
        _t(1, date(2026, 5, 3), -50000, 4),
        _t(2, date(2026, 5, 20), 20000, 4),
        _t(3, date(2026, 5, 10), 100000, 2),
        _t(4, date(2026, 5, 11), -30000, 1),
        _t(5, date(2026, 5, 12), -9000, 3),  # neutra comum nao conta como investido
    ]
    cubo = _cubo(transacoes, Periodo(date(2026, 5, 1), date(2026, 5, 31)))
    assert (cubo.totais.investido.aplicado, cubo.totais.investido.resgatado) == (50000, 20000)
    assert cubo.totais.investido.liquido == 30000
    assert cubo.meses[0].investido_liquido == 30000
    assert (cubo.totais.entradas, cubo.totais.saidas, cubo.totais.saldo) == (100000, 30000, 70000)


def test_resgate_maior_que_aplicacao_da_liquido_negativo():
    transacoes = [_t(1, date(2026, 5, 3), -1000, 4), _t(2, date(2026, 5, 4), 5000, 4)]
    cubo = _cubo(transacoes, Periodo(date(2026, 5, 1), date(2026, 5, 31)))
    assert cubo.totais.investido.liquido == -4000


def test_lacunas_e_meses_parciais():
    transacoes = [
        _t(1, date(2026, 1, 15), -1000, 1),  # mes cortado pelo inicio
        _t(2, date(2026, 3, 1), -2000, 1),
        _t(3, date(2026, 3, 31), -2000, 1),  # mes completo
        _t(4, date(2026, 4, 2), -500, 1),  # dados nao vao ate o fim: parcial (regra de /meses)
        _t(5, date(2026, 4, 10), -500, 1),
    ]
    cubo = _cubo(transacoes, Periodo(date(2026, 1, 10), date(2026, 5, 20)))
    por_mes = {m.mes: m for m in cubo.meses}
    assert list(por_mes) == ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]
    assert por_mes["2026-01"].parcial and not por_mes["2026-01"].sem_extrato
    assert por_mes["2026-02"].sem_extrato and not por_mes["2026-02"].parcial
    assert por_mes["2026-02"].saidas == 0 and por_mes["2026-02"].quantidade == 0
    assert not por_mes["2026-03"].parcial and not por_mes["2026-03"].sem_extrato
    assert por_mes["2026-04"].parcial
    assert por_mes["2026-05"].sem_extrato and por_mes["2026-05"].parcial  # intervalo corta maio


def test_periodo_sem_lancamentos():
    cubo = _cubo([], Periodo(date(2026, 1, 1), date(2026, 2, 28)))
    assert cubo.quantidade == 0 and not cubo.celulas and not cubo.categorias
    assert all(m.sem_extrato for m in cubo.meses)
    assert cubo.totais.saldo == 0


def test_orcamentos_situacao_e_limite_proporcional():
    transacoes = [
        _t(1, date(2026, 4, 2), -26000, 1),  # 26000 de 30000 = 86,67% -> atencao
        _t(2, date(2026, 4, 3), -40000, 5),  # 40000 de 30000 -> estourou
    ]
    orcamentos = [Orcamento(1, 30000), Orcamento(5, 30000)]
    cubo = _cubo(transacoes, Periodo(date(2026, 4, 1), date(2026, 4, 30)), orcamentos)
    por_cat = {o.categoria_id: o for o in cubo.orcamentos}
    assert (por_cat[1].gasto, por_cat[1].limite_periodo) == (26000, 30000)
    assert por_cat[1].restante_centavos == 4000  # limite - gasto
    assert por_cat[5].restante_centavos == -10000  # negativo quando passou
    assert por_cat[1].situacao == "atencao" and por_cat[1].percentual == Decimal("86.67")
    assert por_cat[5].situacao == "estourou" and por_cat[5].percentual == Decimal("133.33")

    # intervalo de 10 dias: limite proporcional (1/3); mesmos gastos estouram a meta de Mercado
    parcial = _cubo(transacoes, Periodo(date(2026, 4, 1), date(2026, 4, 10)), [Orcamento(1, 30000)])
    assert parcial.orcamentos[0].limite_periodo == 10000
    assert parcial.orcamentos[0].situacao == "estourou"


def test_meta_sem_gasto_fica_ok_e_com_zero_percentual():
    cubo = _cubo([], Periodo(date(2026, 4, 1), date(2026, 4, 30)), [Orcamento(1, 30000)])
    o = cubo.orcamentos[0]
    assert (o.gasto, o.situacao, o.percentual) == (0, "ok", Decimal("0.00"))
    assert o.restante_centavos == 30000


def test_categoria_inexistente_e_erro_sem_dados_no_texto():
    transacoes = [_t(1, date(2026, 4, 2), -26000, 99)]
    with pytest.raises(ValueError) as erro:
        _cubo(transacoes, Periodo(date(2026, 4, 1), date(2026, 4, 30)))
    assert "26000" not in str(erro.value)
