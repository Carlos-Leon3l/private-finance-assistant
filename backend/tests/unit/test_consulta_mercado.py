"""`cdi_base_100` (dominio) e as regras de estado/periodo de `aplicacao.mercado` (RF-05)."""

from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace

import pytest

from assistente.aplicacao.mercado import (
    Estado,
    LimiteCodigos,
    classificar_estado,
    consultar_serie,
    dias_uteis_desde,
    hoje_brasilia,
    inicio_do_periodo,
)
from assistente.dominio.mercado import (
    CEM_E4,
    INDICADORES_BCB,
    Grandeza,
    Periodicidade,
    Ponto,
    TickerInvalido,
    cdi_acumulado_12m,
    cdi_base_100,
)
from assistente.portas.mercado import LIMITE_VISIVEIS


def test_cdi_base_100_comeca_em_100_e_bate_com_acumulado_12m():
    datas = [date(2025, 1, 2) + timedelta(days=7 * i) for i in range(52)] + [date(2026, 1, 2)]
    pontos = [Ponto(d, 150_000) for d in datas]
    indice = cdi_base_100(pontos, date(2025, 1, 2))
    assert indice[0] == Ponto(date(2025, 1, 2), CEM_E4)
    assert all(a.valor_e4 < b.valor_e4 for a, b in zip(indice, indice[1:], strict=False))
    # mesma janela (2025-01-02, 2026-01-02] e mesmos fatores do acumulado de 12 meses
    acumulado = cdi_acumulado_12m(pontos)
    assert acumulado is not None
    assert indice[-1].valor_e4 == CEM_E4 + acumulado


def test_cdi_base_100_lacunas_e_sem_dados():
    assert cdi_base_100([Ponto(date(2026, 1, 2), 150_000)]) == []
    assert cdi_base_100([Ponto(date(2026, 1, 2), None), Ponto(date(2026, 1, 5), 1)]) == []
    com_lacuna = cdi_base_100(
        [
            Ponto(date(2026, 1, 2), 150_000),
            Ponto(date(2026, 1, 5), None),
            Ponto(date(2026, 1, 6), 150_000),
        ]
    )
    assert [p.data for p in com_lacuna] == [date(2026, 1, 2), date(2026, 1, 6)]
    assert com_lacuna[1].valor_e4 > CEM_E4


@pytest.mark.parametrize(
    ("referencia", "hoje", "esperado"),
    [
        (date(2026, 12, 4), date(2026, 12, 4), 0),
        (date(2026, 12, 3), date(2026, 12, 4), 1),
        (date(2026, 12, 4), date(2026, 12, 7), 1),  # sexta -> segunda
        (date(2026, 12, 4), date(2026, 12, 8), 2),
        (date(2026, 12, 4), date(2026, 12, 9), 3),
        (date(2026, 11, 27), date(2026, 12, 11), 10),
        (date(2026, 12, 5), date(2026, 12, 6), 0),  # sabado -> domingo
    ],
)
def test_dias_uteis_desde(referencia, hoje, esperado):
    assert dias_uteis_desde(referencia, hoje) == esperado


def test_classificar_estado():
    hoje = date(2026, 12, 9)  # quarta
    assert classificar_estado(None, hoje) is Estado.SEM_DADOS
    assert classificar_estado(date(2026, 12, 7), hoje) is Estado.OK
    assert classificar_estado(date(2026, 12, 4), hoje) is Estado.DESATUALIZADO
    mensal = Periodicidade.MENSAL
    # IPCA: 45 dias contados do fim do mes de referencia
    assert classificar_estado(date(2026, 10, 1), date(2026, 12, 15), mensal) is Estado.OK
    assert classificar_estado(date(2026, 10, 1), date(2026, 12, 16), mensal) is Estado.DESATUALIZADO


def test_inicio_do_periodo_e_hoje_brasilia():
    hoje = date(2026, 3, 31)
    assert inicio_do_periodo("1m", hoje) == date(2026, 2, 28)
    assert inicio_do_periodo("6m", hoje) == date(2025, 9, 30)
    assert inicio_do_periodo("1a", date(2028, 2, 29)) == date(2027, 2, 28)
    assert inicio_do_periodo("5a", hoje) == date(2021, 3, 31)
    assert hoje_brasilia(datetime(2026, 12, 5, 2, 59, tzinfo=UTC)) == date(2026, 12, 4)
    assert hoje_brasilia(datetime(2026, 12, 5, 3, 0, tzinfo=UTC)) == date(2026, 12, 5)


def test_ptax_e_valor_e_os_demais_sao_taxa():
    grandezas = {i.codigo: i.grandeza for i in INDICADORES_BCB}
    assert grandezas == {
        "selic": Grandeza.TAXA,
        "cdi": Grandeza.TAXA,
        "ipca": Grandeza.TAXA,
        "ptax": Grandeza.VALOR,
    }
    assert next(i for i in INDICADORES_BCB if i.codigo == "ptax").sgs == 1


def test_consultar_serie_mais_ativos_que_o_visivel_levanta_limite_proprio():
    class RepoFalso:
        def listar_ativos_visiveis(self, somente_ativos=False):
            return [SimpleNamespace(codigo=f"T{i}", nome="X") for i in range(LIMITE_VISIVEIS + 1)]

        def serie(self, *_a, **_k):
            return []

    with pytest.raises(LimiteCodigos):
        consultar_serie(RepoFalso(), None, "1a", date(2026, 12, 4))
    with pytest.raises(TickerInvalido):
        consultar_serie(RepoFalso(), ["<x>"], "1a", date(2026, 12, 4))
