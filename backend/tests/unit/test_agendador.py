"""Agendador da coleta (RF-04): relogio injetado, UTC-03:00 fixo, dias uteis 09:00/18:30."""

import logging
import sqlite3
from datetime import UTC, datetime, timedelta

import pytest

from assistente.aplicacao.agendador import FUSO_BRASILIA, Agendador, janela_atual
from assistente.portas.fila import TIPO_COLETAR_MERCADO


def _brt(ano: int, mes: int, dia: int, hora: int, minuto: int = 0) -> datetime:
    return datetime(ano, mes, dia, hora, minuto, tzinfo=FUSO_BRASILIA)


class Relogio:
    def __init__(self, agora: datetime) -> None:
        self.agora = agora

    def __call__(self) -> datetime:
        return self.agora.astimezone(UTC)

    def ir(self, quando: datetime) -> None:
        self.agora = quando


class FilaFalsa:
    def __init__(self) -> None:
        self.pedidos: list[str] = []
        self.falhas = 0

    def enfileirar_tarefa(self, tipo: str) -> int:
        if self.falhas:
            self.falhas -= 1
            raise sqlite3.OperationalError("database is locked SEGREDO-FICTICIO")
        self.pedidos.append(tipo)
        return 7


class MercadoFalso:
    def __init__(self, ultimo: datetime | None = None) -> None:
        self.ultimo = ultimo

    def ultimo_sucesso(self) -> datetime | None:
        return self.ultimo


def _agendador(agora: datetime, ultimo: datetime | None = None):
    relogio, fila, mercado = Relogio(agora), FilaFalsa(), MercadoFalso(ultimo)
    return Agendador(fila, mercado, relogio), relogio, fila, mercado


# 2026-12-04 e sexta-feira.


@pytest.mark.parametrize(
    ("agora", "esperada"),
    [
        (_brt(2026, 12, 4, 9, 0), _brt(2026, 12, 4, 9, 0)),
        (_brt(2026, 12, 4, 8, 59), _brt(2026, 12, 3, 18, 30)),
        (_brt(2026, 12, 4, 18, 29), _brt(2026, 12, 4, 9, 0)),
        (_brt(2026, 12, 4, 23, 0), _brt(2026, 12, 4, 18, 30)),
        (_brt(2026, 12, 5, 12, 0), _brt(2026, 12, 4, 18, 30)),  # sabado
        (_brt(2026, 12, 7, 8, 0), _brt(2026, 12, 4, 18, 30)),  # segunda antes das 9h
        (_brt(2026, 12, 7, 9, 0), _brt(2026, 12, 7, 9, 0)),
    ],
)
def test_janela_atual_em_utc_menos_3(agora, esperada):
    assert janela_atual(agora.astimezone(UTC)) == esperada


def test_janela_usa_utc_menos_3_fixo():
    # 12:00 UTC = 09:00 em Brasilia (sem horario de verao).
    assert janela_atual(datetime(2026, 1, 15, 12, 0, tzinfo=UTC)) == _brt(2026, 1, 15, 9, 0)
    assert janela_atual(datetime(2026, 1, 15, 11, 59, tzinfo=UTC)) == _brt(2026, 1, 14, 18, 30)


def test_janela_exige_fuso():
    with pytest.raises(ValueError):
        janela_atual(datetime(2026, 12, 4, 12, 0))


def test_inicio_sem_sucesso_enfileira_uma_vez_por_janela():
    ag, relogio, fila, _ = _agendador(_brt(2026, 12, 4, 10, 0))
    assert ag.verificar() == 7
    assert fila.pedidos == [TIPO_COLETAR_MERCADO]
    relogio.ir(_brt(2026, 12, 4, 12, 0))
    assert ag.verificar() is None
    assert ag.verificar() is None
    assert len(fila.pedidos) == 1


def test_inicio_com_sucesso_antigo_enfileira():
    ag, _, fila, _ = _agendador(_brt(2026, 12, 5, 12, 0), _brt(2026, 12, 4, 18, 31))  # 17,5 h
    assert ag.verificar() == 7
    assert len(fila.pedidos) == 1


def test_inicio_com_sucesso_recente_nao_enfileira_e_espera_a_proxima_janela():
    ag, relogio, fila, mercado = _agendador(_brt(2026, 12, 4, 10, 0), _brt(2026, 12, 4, 9, 5))
    assert ag.verificar() is None
    relogio.ir(_brt(2026, 12, 4, 18, 29))
    assert ag.verificar() is None
    relogio.ir(_brt(2026, 12, 4, 18, 30))
    assert ag.verificar() == 7
    relogio.ir(_brt(2026, 12, 4, 18, 31))
    assert ag.verificar() is None
    mercado.ultimo = _brt(2026, 12, 4, 18, 32)
    relogio.ir(_brt(2026, 12, 4, 23, 0))
    assert ag.verificar() is None
    assert len(fila.pedidos) == 1


def test_coleta_manual_depois_do_horario_cobre_a_janela():
    ag, relogio, fila, mercado = _agendador(_brt(2026, 12, 4, 10, 0), _brt(2026, 12, 4, 9, 5))
    ag.verificar()
    mercado.ultimo = _brt(2026, 12, 4, 18, 30) + timedelta(seconds=20)
    relogio.ir(_brt(2026, 12, 4, 18, 45))
    assert ag.verificar() is None
    assert fila.pedidos == []


def test_fim_de_semana_nao_enfileira():
    ultimo = _brt(2026, 12, 4, 18, 31)
    ag, relogio, fila, _ = _agendador(_brt(2026, 12, 5, 6, 0), ultimo)  # 11,5 h: nao
    assert ag.verificar() is None
    instante = _brt(2026, 12, 5, 6, 0)
    while instante < _brt(2026, 12, 7, 9, 0):
        relogio.ir(instante)
        assert ag.verificar() is None
        instante += timedelta(minutes=30)
    relogio.ir(_brt(2026, 12, 7, 9, 0))
    assert ag.verificar() == 7
    assert len(fila.pedidos) == 1


def test_coleta_que_falhou_nao_reenfileira_na_mesma_janela():
    # Sucesso nao avanca (todas as fontes falharam), mas a janela ja foi tratada.
    ag, relogio, fila, _ = _agendador(_brt(2026, 12, 4, 9, 0), _brt(2026, 12, 4, 8, 0))
    assert ag.verificar() == 7
    for minuto in range(1, 60, 7):
        relogio.ir(_brt(2026, 12, 4, 9, minuto))
        assert ag.verificar() is None
    assert len(fila.pedidos) == 1


def test_erro_do_banco_so_registra_codigo_e_tenta_na_proxima_volta(caplog):
    caplog.set_level(logging.DEBUG)
    ag, _, fila, _ = _agendador(_brt(2026, 12, 4, 10, 0))
    fila.falhas = 1
    assert ag.verificar() is None
    assert "excecao:operationalerror" in caplog.text
    assert "SEGREDO-FICTICIO" not in caplog.text
    assert ag.verificar() == 7
    assert fila.pedidos == [TIPO_COLETAR_MERCADO]


def test_inicio_e_janela_ao_mesmo_tempo_enfileiram_uma_vez(caplog):
    # Sexta 09:30, ultimo sucesso quinta 18:31 (15 h): vale pelo inicio E pela janela.
    caplog.set_level(logging.INFO)
    ag, relogio, fila, _ = _agendador(_brt(2026, 12, 4, 9, 30), _brt(2026, 12, 3, 18, 31))
    assert ag.verificar() == 7
    assert "motivo=inicio" in caplog.text
    relogio.ir(_brt(2026, 12, 4, 9, 45))
    assert ag.verificar() is None
    assert len(fila.pedidos) == 1
    relogio.ir(_brt(2026, 12, 4, 18, 30))
    assert ag.verificar() == 7  # proxima janela: motivo janela
    assert "motivo=janela" in caplog.text
    assert len(fila.pedidos) == 2
