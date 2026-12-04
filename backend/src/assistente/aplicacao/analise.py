"""Caso de uso `analisar` (RF-01/02/04/07): cubo do periodo + comparativo + insights.

Orquestra a porta (agregacoes SQL, uma consulta por periodo) e o dominio puro. Todas as
leituras ocorrem em um unico snapshot (`repo.transacao()`). Mensagens de erro nunca citam
descricoes nem valores.
"""

from dataclasses import dataclass
from datetime import date

from assistente.dominio.analise import (
    CuboAnalise,
    Periodo,
    TotaisAnalise,
    calcular_cubo,
    calcular_totais_periodo,
    gasto_por_categoria,
)
from assistente.dominio.categoria import TipoCategoria
from assistente.dominio.insights import (
    JANELA_RECORRENTE_MESES,
    QUANTIDADE_MAIORES_GASTOS,
    Insight,
    OrcamentoAvaliado,
    ResumoRecorrentes,
    detectar_recorrentes,
    insights_de_categorias,
    insights_de_metas,
    maiores_gastos,
    resumir_recorrentes,
)
from assistente.portas.repositorio import UnidadeDeTrabalho

__all__ = ["Comparativo", "ResultadoAnalise", "analisar"]

PERIODOS_ANTERIORES = 3


@dataclass(frozen=True, slots=True)
class Comparativo:
    de: date
    ate: date
    totais: TotaisAnalise


@dataclass(frozen=True, slots=True)
class ResultadoAnalise:
    periodo: Periodo
    cubo: CuboAnalise
    comparativo: Comparativo | None
    insights: tuple[Insight, ...]
    recorrentes: ResumoRecorrentes


def _inicio_da_janela(fim: date) -> date:
    indice = fim.year * 12 + fim.month - 1 - (JANELA_RECORRENTE_MESES - 1)
    ano, mes = divmod(indice, 12)
    return date(ano, mes + 1, 1) if ano >= 1 else date(1, 1, 1)


def analisar(repo: UnidadeDeTrabalho, de: date, ate: date) -> ResultadoAnalise:
    """`PeriodoInvalido` (ValueError) se `de > ate` ou o periodo passar de 24 meses."""
    periodo = Periodo(de, ate)
    with repo.transacao():
        categorias = {c.id: c for c in repo.categorias.listar(incluir_inativas=True) if c.id}
        por_mes = repo.transacoes.agregados_no_intervalo_por_mes(de, ate)
        orcamentos = repo.orcamentos.listar()
        cubo = calcular_cubo(periodo, por_mes, categorias, orcamentos)

        anteriores = []  # agregados de cada periodo anterior que teve lancamentos
        comparativo = None
        for n in range(1, PERIODOS_ANTERIORES + 1):
            anterior = periodo.anterior(n)
            if anterior is None:
                break
            agregados = repo.transacoes.agregados_no_intervalo(anterior.de, anterior.ate)
            if not agregados:
                continue
            anteriores.append(agregados)
            if n == 1:
                comparativo = Comparativo(
                    anterior.de, anterior.ate, calcular_totais_periodo(agregados, categorias)
                )

        insights: list[Insight] = insights_de_metas(
            OrcamentoAvaliado(o.categoria_id, o.limite_periodo, o.gasto) for o in cubo.orcamentos
        )
        if cubo.quantidade:
            gasto_atual = gasto_por_categoria((a for m in por_mes for a in m.agregados), categorias)
            insights += insights_de_categorias(
                gasto_atual, [gasto_por_categoria(ag, categorias) for ag in anteriores]
            )
            candidatas = repo.transacoes.saidas_recorrentes_candidatas(_inicio_da_janela(ate), ate)
            gastos = [  # so gasto real: sem categoria ou categoria `saida`
                t
                for t in candidatas
                if t.categoria_id is None or categorias[t.categoria_id].tipo is TipoCategoria.SAIDA
            ]
            insights += detectar_recorrentes(gastos, ate)
            maiores = maiores_gastos(
                repo.transacoes.maiores_saidas(de, ate, QUANTIDADE_MAIORES_GASTOS)
            )
            if maiores is not None:
                insights.append(maiores)
    return ResultadoAnalise(
        periodo, cubo, comparativo, tuple(insights), resumir_recorrentes(insights)
    )
