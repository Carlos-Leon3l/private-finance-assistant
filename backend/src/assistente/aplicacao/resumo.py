"""Casos de uso de consulta mensal (RF-08) e de desfazer importacao (RF-10)."""

import calendar
from dataclasses import dataclass
from datetime import date

from assistente.dominio.metricas import ResumoMensal, calcular_resumo
from assistente.portas.repositorio import NaoEncontrado, UnidadeDeTrabalho

__all__ = ["ResumoDoMes", "SaldoDaConta", "desfazer_importacao", "resumo_do_mes"]


@dataclass(frozen=True, slots=True)
class SaldoDaConta:
    """Ultimo saldo informado pelo banco com data <= fim do mes (`None` se nao houver)."""

    conta_id: int
    apelido: str | None
    data: date | None
    valor_centavos: int | None


@dataclass(frozen=True, slots=True)
class ResumoDoMes:
    """`resumo` deterministico do dominio + `saldos_informados` por conta (RF-08)."""

    resumo: ResumoMensal
    saldos_informados: tuple[SaldoDaConta, ...]


def _fim_do_mes(mes: str) -> date:
    ano, numero = (int(p) for p in mes.split("-"))
    return date(ano, numero, calendar.monthrange(ano, numero)[1])


def resumo_do_mes(repo: UnidadeDeTrabalho, mes: str) -> ResumoDoMes:
    """Mes no formato `AAAA-MM` (`ValueError` se invalido). Mes vazio -> zeros.

    Todas as leituras ocorrem dentro de `repo.transacao()` (snapshot consistente).
    """
    with repo.transacao():
        return _resumo_do_mes(repo, mes)


def _resumo_do_mes(repo: UnidadeDeTrabalho, mes: str) -> ResumoDoMes:
    transacoes = repo.transacoes.transacoes_do_mes(mes)  # valida o formato
    categorias = {c.id: c for c in repo.categorias.listar(incluir_inativas=True) if c.id}
    resumo = calcular_resumo(transacoes, categorias, mes)

    fim = _fim_do_mes(mes)
    saldos = []
    for conta in repo.contas.listar_contas():
        saldo = repo.saldos.ultimo_saldo_ate(conta.id, fim)
        saldos.append(
            SaldoDaConta(
                conta_id=conta.id,
                apelido=conta.apelido,
                data=saldo.data if saldo else None,
                valor_centavos=saldo.valor_centavos if saldo else None,
            )
        )
    return ResumoDoMes(resumo=resumo, saldos_informados=tuple(saldos))


def desfazer_importacao(repo: UnidadeDeTrabalho, importacao_id: int) -> int:
    """RF-10: apaga a importacao; devolve quantas transacoes foram apagadas.

    Transacoes tambem contidas em outra importacao sao mantidas. `NaoEncontrado` se nao existir.
    """
    with repo.transacao():
        if repo.importacoes.obter_importacao(importacao_id) is None:
            raise NaoEncontrado("importacao inexistente")
        removidas = repo.importacoes.excluir_importacao(importacao_id)
        repo.fila.limpar_falhas_resolvidas()
    return removidas
