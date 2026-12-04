"""Insights deterministicos (RF-02): 1 caso positivo e 1 negativo por tipo."""

from datetime import date
from decimal import Decimal

from assistente.dominio.insights import (
    OrcamentoAvaliado,
    TipoInsight,
    detectar_recorrentes,
    insights_de_categorias,
    insights_de_metas,
    maiores_gastos,
    resumir_recorrentes,
    situacao_da_meta,
)
from assistente.dominio.transacao import Transacao


def _t(i, dia, valor, descricao="X", cat=1):
    return Transacao(id=i, conta_id=1, data=dia, descricao=descricao, valor_centavos=valor,
                     categoria_id=cat)  # fmt: skip


# ----------------------------------------------------------- acima/abaixo da media


def test_acima_da_media_positivo():
    # media dos 3 anteriores = 10000; atual 16000 -> +60% e +R$ 60
    r = insights_de_categorias({1: 16000}, [{1: 10000}, {1: 10000}, {1: 10000}])
    assert len(r) == 1
    i = r[0]
    assert i.tipo is TipoInsight.CATEGORIA_ACIMA_MEDIA and i.categoria_id == 1
    assert (i.valor_centavos, i.referencia_centavos, i.variacao) == (16000, 10000, Decimal("60.00"))


def test_acima_da_media_negativo_por_percentual_ou_valor_baixo():
    # +10% (abaixo de 20%) mesmo com diferenca grande
    assert insights_de_categorias({1: 110000}, [{1: 100000}] * 3) == []
    # +50% mas diferenca de apenas R$ 20 (< R$ 50)
    assert insights_de_categorias({1: 6000}, [{1: 4000}] * 3) == []
    # sem periodos anteriores com dados
    assert insights_de_categorias({1: 99999}, []) == []
    # media zero: sem base de comparacao
    assert insights_de_categorias({1: 99999}, [{2: 5}] * 3) == []


def test_limites_exatos_de_20_por_cento_e_50_reais_contam():
    r = insights_de_categorias({1: 30000}, [{1: 25000}])  # +20% e +R$ 50 exatos
    assert [i.tipo for i in r] == [TipoInsight.CATEGORIA_ACIMA_MEDIA]


def test_abaixo_da_media_e_periodos_sem_dados_nao_entram():
    # so 2 periodos tiveram dados (o chamador ja filtra): media = (20000 + 20000) / 2
    r = insights_de_categorias({1: 10000}, [{1: 20000}, {1: 20000}])
    assert [(i.tipo, i.variacao) for i in r] == [
        (TipoInsight.CATEGORIA_ABAIXO_MEDIA, Decimal("-50.00"))
    ]
    # periodo anterior sem gasto na categoria conta como zero na media: (30000+0+0)/3 = 10000
    r = insights_de_categorias({1: 30000}, [{1: 30000}, {2: 1}, {2: 1}])
    assert [(i.tipo, i.referencia_centavos) for i in r] == [
        (TipoInsight.CATEGORIA_ACIMA_MEDIA, 10000)
    ]


def test_ordem_deterministica_maior_diferenca_primeiro():
    r = insights_de_categorias({1: 20000, 2: 90000}, [{1: 10000, 2: 10000}] * 2)
    assert [i.categoria_id for i in r] == [2, 1]


# ---------------------------------------------------------------- maiores gastos


def test_maiores_gastos_cinco_maiores_com_desempate():
    saidas = [_t(i, date(2026, 5, i), -(i * 1000), f"LOJA {i}") for i in range(1, 9)]
    saidas.append(_t(20, date(2026, 5, 9), -8000, "EMPATE"))  # empata com i=8, data mais nova
    saidas.append(_t(21, date(2026, 5, 9), 999999, "CREDITO"))  # credito nunca entra
    i = maiores_gastos(saidas)
    assert i is not None and i.tipo is TipoInsight.MAIORES_GASTOS
    assert [x.transacao_id for x in i.itens] == [20, 8, 7, 6, 5]
    assert [x.valor_centavos for x in i.itens] == [8000, 8000, 7000, 6000, 5000]


def test_maiores_gastos_sem_saidas_e_none():
    assert maiores_gastos([]) is None
    assert maiores_gastos([_t(1, date(2026, 5, 1), 5000)]) is None


# -------------------------------------------------------------------- recorrente


def _mensal(valores, descricao="Streaming  Falso", inicio_id=1):
    return [_t(inicio_id + k, date(2026, 5 - k, 10), -v, descricao) for k, v in enumerate(valores)]


def test_recorrente_3_de_4_meses_com_variacao_ate_10_por_cento():
    saidas = _mensal([5000, 5200, 4900])  # mai, abr, mar; fev ausente
    r = detectar_recorrentes(saidas, date(2026, 5, 31))
    assert len(r) == 1
    i = r[0]
    assert i.tipo is TipoInsight.RECORRENTE
    assert i.valor_centavos == 5000 and i.transacao_ids == (1, 2, 3)
    assert i.descricao == "Streaming  Falso"


def test_recorrente_normaliza_a_descricao():
    saidas = [
        _t(1, date(2026, 5, 10), -5000, "NETFLIX"),
        _t(2, date(2026, 4, 10), -5000, " netflix "),
        _t(3, date(2026, 3, 10), -5000, "Néтflix".replace("т", "t")),
    ]
    assert len(detectar_recorrentes(saidas, date(2026, 5, 31))) == 1


def test_recorrente_negativos():
    fim = date(2026, 5, 31)
    assert detectar_recorrentes(_mensal([5000, 5000]), fim) == []  # so 2 meses
    assert detectar_recorrentes(_mensal([5000, 8000, 5000, 8000]), fim) == []  # fora de +-10%
    # 3 meses mas um fora da faixa -> so 2 dentro
    assert detectar_recorrentes(_mensal([5000, 5000, 9000]), fim) == []
    # meses fora da janela de 4 meses terminando em `fim` nao contam
    antigas = [_t(i, date(2025, 10 + i, 10), -5000, "ASSINATURA") for i in range(3)]
    assert detectar_recorrentes(antigas, fim) == []
    # creditos nunca sao recorrentes de gasto
    assert detectar_recorrentes([_t(i, date(2026, 5 - i, 1), 5000) for i in range(3)], fim) == []


def test_recorrente_limite_de_10_por_cento_inclusivo():
    r = detectar_recorrentes(_mensal([10000, 11000, 9000]), date(2026, 5, 31))
    assert len(r) == 1 and r[0].valor_centavos == 10000


# ------------------------------------------------------------------------- metas


def test_situacao_da_meta_limiares():
    assert situacao_da_meta(7999, 10000) == "ok"
    assert situacao_da_meta(8000, 10000) == "atencao"
    assert situacao_da_meta(10000, 10000) == "atencao"
    assert situacao_da_meta(10001, 10000) == "estourou"
    assert situacao_da_meta(0, 0) == "ok"
    assert situacao_da_meta(1, 0) == "estourou"


def test_insights_de_metas_estourada_e_atencao_positivo_e_negativo():
    r = insights_de_metas(
        [
            OrcamentoAvaliado(3, 10000, 5000),  # ok -> nenhum
            OrcamentoAvaliado(2, 10000, 8500),
            OrcamentoAvaliado(1, 10000, 12000),
        ]
    )
    assert [(i.tipo, i.categoria_id) for i in r] == [
        (TipoInsight.META_ESTOURADA, 1),
        (TipoInsight.META_EM_ATENCAO, 2),
    ]
    assert (r[0].valor_centavos, r[0].referencia_centavos, r[0].variacao) == (
        12000,
        10000,
        Decimal("120.00"),
    )


def test_resumir_recorrentes_soma_so_os_recorrentes():
    base = [_t(i, date(2026, m, 5), -5000, "A") for i, m in enumerate((2, 3, 4))]
    base += [_t(10 + i, date(2026, m, 6), -2500, "B") for i, m in enumerate((2, 3, 4))]
    achados = detectar_recorrentes(base, date(2026, 4, 30))
    resumo = resumir_recorrentes(achados)
    assert (resumo.quantidade, resumo.total_mensal_centavos) == (2, 7500)
    assert resumir_recorrentes([]) == resumir_recorrentes(
        [i for i in achados if i.tipo is TipoInsight.MAIORES_GASTOS]
    )
    assert resumir_recorrentes([]).total_mensal_centavos == 0
