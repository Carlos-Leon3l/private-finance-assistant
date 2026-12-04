"""Agendador da coleta de mercado (RF-04), chamado a cada volta do laco do worker.

Regras (relogio injetado; fuso FIXO UTC-03:00, sem horario de verao, entao sem `tzdata`):
- janelas em dias uteis (segunda a sexta) as 09:00 e as 18:30 do horario de Brasilia;
- a janela atual e o horario agendado mais recente que ja passou. Ela enfileira a coleta
  UMA vez se o ultimo sucesso for anterior a ela (coleta manual depois do horario ja a
  cobre); a mesma janela nunca enfileira duas vezes neste processo;
- na primeira verificacao, tambem enfileira se o ultimo sucesso tiver mais de 12 h (ou
  se nunca houve sucesso);
- erro do banco (ex.: `sqlite3.OperationalError` por `busy_timeout`) e so registrado
  como codigo; a verificacao e repetida na proxima volta do laco.

A fila ja e idempotente (`enfileirar_tarefa` devolve a tarefa ativa), entao um pedido
manual simultaneo nunca gera duas coletas.
"""

import logging
from collections.abc import Callable
from datetime import datetime, time, timedelta, timezone

from assistente.portas.fila import TIPO_COLETAR_MERCADO, Fila
from assistente.portas.mercado import RepositorioMercado

__all__ = [
    "FUSO_BRASILIA",
    "HORARIOS_COLETA",
    "LIMITE_SEM_SUCESSO",
    "Agendador",
    "janela_atual",
]

_log = logging.getLogger(__name__)

FUSO_BRASILIA = timezone(timedelta(hours=-3))
HORARIOS_COLETA: tuple[time, ...] = (time(9, 0), time(18, 30))
LIMITE_SEM_SUCESSO = timedelta(hours=12)
_SEXTA = 4

Relogio = Callable[[], datetime]


def janela_atual(agora: datetime) -> datetime:
    """Horario agendado (dia util, 09:00/18:30 em UTC-03:00) mais recente <= `agora`."""
    if agora.tzinfo is None:
        raise ValueError("agora deve ter fuso horario")
    local = agora.astimezone(FUSO_BRASILIA)
    dia = local.date()
    while True:
        if dia.weekday() <= _SEXTA:
            for horario in sorted(HORARIOS_COLETA, reverse=True):
                candidato = datetime.combine(dia, horario, tzinfo=FUSO_BRASILIA)
                if candidato <= local:
                    return candidato
        dia -= timedelta(days=1)


class Agendador:
    def __init__(self, fila: Fila, mercado: RepositorioMercado, relogio: Relogio) -> None:
        self._fila = fila
        self._mercado = mercado
        self._relogio = relogio
        self._iniciado = False
        self._janela_tratada: datetime | None = None

    def verificar(self) -> int | None:
        """Enfileira a coleta se devido; devolve o id da tarefa ou None. Nunca propaga erro."""
        try:
            return self._verificar()
        except Exception as erro:
            _log.error("agendador: erro codigo=excecao:%s", type(erro).__name__.lower())
            return None

    def _verificar(self) -> int | None:
        agora = self._relogio()
        janela = janela_atual(agora)
        primeira = not self._iniciado
        if not primeira and janela == self._janela_tratada:
            return None
        ultimo = self._mercado.ultimo_sucesso()
        pela_janela = janela != self._janela_tratada and (ultimo is None or ultimo < janela)
        pelo_inicio = primeira and (ultimo is None or agora - ultimo > LIMITE_SEM_SUCESSO)
        tarefa_id = None
        if pela_janela or pelo_inicio:
            tarefa_id = self._fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
            _log.info(
                "agendador: coleta enfileirada tarefa=%d motivo=%s",
                tarefa_id,
                "inicio" if pelo_inicio else "janela",
            )
        # So marca depois de enfileirar: erro acima tenta de novo na proxima volta.
        self._janela_tratada = janela
        self._iniciado = True
        return tarefa_id
