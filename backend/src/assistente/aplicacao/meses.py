"""Caso de uso `listar_meses` (RF-07 da fase frontend): meses com transacoes e seus totais.

Os totais vem de `dominio.metricas.calcular_totais`, que aplica a MESMA regra de
`calcular_resumo` (neutras fora, estornos abatendo, sem categoria pelo sinal); por isso
cada item bate com `resumo_do_mes` do mesmo mes.
"""

from dataclasses import dataclass
from datetime import date

from assistente.dominio.metricas import calcular_totais
from assistente.portas.repositorio import UnidadeDeTrabalho

__all__ = ["MesComTransacoes", "listar_meses"]


@dataclass(frozen=True, slots=True)
class MesComTransacoes:
    mes: str
    quantidade: int
    entradas: int
    saidas: int
    saldo_mes: int
    no_vermelho: bool
    primeira_data: date
    ultima_data: date


def listar_meses(repo: UnidadeDeTrabalho) -> list[MesComTransacoes]:
    """Mais recente primeiro; so meses com ao menos uma transacao. Leitura em snapshot."""
    with repo.transacao():
        categorias = {c.id: c for c in repo.categorias.listar(incluir_inativas=True) if c.id}
        brutos = repo.transacoes.agregados_por_mes()
    resultado = []
    for bruto in brutos:
        totais = calcular_totais(bruto.agregados, categorias)
        resultado.append(
            MesComTransacoes(
                mes=bruto.mes,
                quantidade=bruto.quantidade,
                entradas=totais.entradas,
                saidas=totais.saidas,
                saldo_mes=totais.saldo_mes,
                no_vermelho=totais.no_vermelho,
                primeira_data=bruto.primeira_data,
                ultima_data=bruto.ultima_data,
            )
        )
    return resultado
