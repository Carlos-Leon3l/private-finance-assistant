"""Caso de uso `coletar_mercado` (RF-03, RF-04) com fontes FALSAS. Sem rede."""

import logging
import sqlite3
import threading
import time
from datetime import UTC, date, datetime, timedelta

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.coletar_mercado import (
    CODIGO_FONTES_NAO_CONFIGURADAS,
    FontesMercado,
    ResultadoColeta,
    coletar_mercado,
    processar_tarefa_coleta,
)
from assistente.dominio.mercado import INDICADORES_BCB, Ponto, SituacaoAtivo
from assistente.portas.fila import TIPO_COLETAR_MERCADO, StatusTarefa
from assistente.portas.mercado import AtivoNaoEncontradoNaFonte, ErroFonte, NovaNoticia

AGORA = datetime(2026, 12, 4, 12, 0, tzinfo=UTC)
SEGREDO_FICTICIO = "TEXTO-SENSIVEL-FICTICIO 123,45"


class Relogio:
    def __init__(self) -> None:
        self.agora = AGORA

    def __call__(self) -> datetime:
        return self.agora


class Concorrencia:
    def __init__(self, pausa: float = 0.0) -> None:
        self.pausa = pausa
        self._lock = threading.Lock()
        self.atual = 0
        self.maximo = 0

    def entrar(self) -> None:
        with self._lock:
            self.atual += 1
            self.maximo = max(self.maximo, self.atual)
        if self.pausa:
            time.sleep(self.pausa)
        with self._lock:
            self.atual -= 1


class IndicadoresFalsos:
    def __init__(self, conc: Concorrencia, falhar: set[int] | None = None) -> None:
        self.conc = conc
        self.falhar = falhar or set()
        self.pedidos: list[tuple[int, int]] = []

    def buscar_indicador(self, sgs: int, ultimas: int) -> list[Ponto]:
        self.pedidos.append((sgs, ultimas))
        self.conc.entrar()
        if sgs in self.falhar:
            raise ErroFonte("http_503")
        return [Ponto(date(2026, 12, 2), 150000), Ponto(date(2026, 12, 3), 150100)]


class CotacoesFalsas:
    def __init__(
        self,
        conc: Concorrencia,
        inexistentes: set[str] | None = None,
        travadas: set[str] | None = None,
    ) -> None:
        self.conc = conc
        self.inexistentes = inexistentes or set()
        self.travadas = travadas or set()
        self.liberar = threading.Event()
        self.pedidos: list[tuple[str, str]] = []

    def buscar_cotacoes(self, ticker: str, intervalo: str) -> list[Ponto]:
        self.pedidos.append((ticker, intervalo))
        self.conc.entrar()
        if ticker in self.travadas:
            self.liberar.wait(10)
        if ticker in self.inexistentes:
            raise AtivoNaoEncontradoNaFonte()
        return [Ponto(date(2026, 12, 2), 1_000_000), Ponto(date(2026, 12, 3), None)]


class NoticiasFalsas:
    def __init__(self, conc: Concorrencia, quebrar: bool = False) -> None:
        self.conc = conc
        self.quebrar = quebrar

    def buscar_noticias(self, url: str) -> list[NovaNoticia]:
        self.conc.entrar()
        if self.quebrar:
            raise RuntimeError(SEGREDO_FICTICIO)
        return [
            NovaNoticia("Manchete ficticia A", "https://exemplo.invalid/a", AGORA),
            NovaNoticia("Manchete ficticia B", "https://exemplo.invalid/b?utm_source=x", None),
        ]


@pytest.fixture
def relogio():
    return Relogio()


@pytest.fixture
def banco(tmp_path, relogio):
    b = abrir_banco(tmp_path / "m.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


def _fontes(conc=None, *, indicadores=None, cotacoes=None, noticias=None) -> FontesMercado:
    conc = conc or Concorrencia()
    return FontesMercado(
        indicadores=indicadores or IndicadoresFalsos(conc),
        cotacoes=cotacoes or CotacoesFalsas(conc),
        noticias=noticias or NoticiasFalsas(conc),
    )


def _coletas(banco) -> dict[str, str | None]:
    return {c.fonte: c.erro for c in banco.mercado.listar_coletas()}


def _situacoes(banco) -> dict[str, SituacaoAtivo]:
    return {a.codigo: a.situacao for a in banco.mercado.listar_ativos()}


def test_coleta_completa_grava_tudo_e_chama_o_gancho(banco, relogio):
    banco.mercado.adicionar_fonte("Feed ficticio", "https://exemplo.invalid/feed.xml")
    conc = Concorrencia()
    ind, cot = IndicadoresFalsos(conc), CotacoesFalsas(conc)
    ganchos: list[ResultadoColeta] = []

    r = coletar_mercado(
        banco.mercado,
        _fontes(conc, indicadores=ind, cotacoes=cot),
        apos_coleta=ganchos.append,
        relogio=relogio,
    )

    assert (r.sucessos, r.falhas) == (8, 0)  # 4 BCB + 3 ativos do seed + 1 feed
    assert r.noticias_gravadas == 2
    assert r.pontos_gravados == 4 * 2 + 3 * 1  # lacuna do Yahoo ignorada
    assert ganchos == [r]
    coletas = _coletas(banco)
    assert set(coletas) == {
        "bcb:432",
        "bcb:4389",
        "bcb:433",
        "bcb:1",
        "yahoo:^BVSP",
        "yahoo:USDBRL=X",
        "yahoo:^GSPC",
        "rss:1",
    }
    assert set(coletas.values()) == {None}
    assert banco.mercado.ultimo_sucesso() is not None
    assert len(banco.mercado.listar_noticias()) == 2
    assert {i for i, _ in cot.pedidos} == {"^BVSP", "USDBRL=X", "^GSPC"}
    assert {iv for _, iv in cot.pedidos} == {"5y"}  # primeira vez: historico
    assert dict(ind.pedidos) == {432: 1300, 4389: 1300, 433: 61, 1: 1300}

    # Segunda coleta: incremental.
    ind.pedidos.clear()
    cot.pedidos.clear()
    relogio.agora = AGORA + timedelta(days=1)
    coletar_mercado(banco.mercado, _fontes(conc, indicadores=ind, cotacoes=cot), relogio=relogio)
    assert {iv for _, iv in cot.pedidos} == {"1mo"}
    assert dict(ind.pedidos) == {432: 10, 4389: 10, 433: 3, 1: 10}


def test_falha_de_uma_fonte_nao_afeta_as_outras(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)
    banco.mercado.adicionar_fonte("Feed ficticio", "https://exemplo.invalid/feed.xml")
    conc = Concorrencia()
    cot = CotacoesFalsas(conc, inexistentes={"^GSPC"})
    fontes = _fontes(
        conc,
        indicadores=IndicadoresFalsos(conc, falhar={432}),
        cotacoes=cot,
        noticias=NoticiasFalsas(conc, quebrar=True),
    )

    r = coletar_mercado(banco.mercado, fontes, relogio=relogio)

    assert (r.sucessos, r.falhas) == (5, 3)
    coletas = _coletas(banco)
    assert coletas["bcb:432"] == "http_503"
    assert coletas["yahoo:^GSPC"] == "nao_encontrado"
    assert coletas["rss:1"] == "excecao:runtimeerror"
    assert coletas["bcb:4389"] is None and coletas["yahoo:^BVSP"] is None
    assert banco.mercado.serie("bcb:4389")
    assert _situacoes(banco)["^GSPC"] is SituacaoAtivo.NAO_ENCONTRADO
    assert _situacoes(banco)["^BVSP"] is SituacaoAtivo.OK
    assert SEGREDO_FICTICIO not in caplog.text

    # Ticker inexistente nao e buscado de novo ate ser editado.
    cot.pedidos.clear()
    coletar_mercado(banco.mercado, fontes, relogio=relogio)
    assert "^GSPC" not in {t for t, _ in cot.pedidos}
    ativo = next(a for a in banco.mercado.listar_ativos() if a.codigo == "^GSPC")
    banco.mercado.atualizar_ativo(ativo.id, nome="S&P 500 ficticio")
    cot.pedidos.clear()
    coletar_mercado(banco.mercado, fontes, relogio=relogio)
    assert "^GSPC" in {t for t, _ in cot.pedidos}


def test_fonte_que_nao_responde_estoura_so_o_prazo(banco, relogio):
    conc = Concorrencia()
    cot = CotacoesFalsas(conc, travadas={"USDBRL=X"})
    try:
        inicio = time.monotonic()
        r = coletar_mercado(banco.mercado, _fontes(conc, cotacoes=cot), prazo=0.3, relogio=relogio)
        decorrido = time.monotonic() - inicio
    finally:
        cot.liberar.set()
    assert decorrido < 5
    assert (r.sucessos, r.falhas) == (6, 1)
    coletas = _coletas(banco)
    assert coletas["yahoo:USDBRL=X"] == "timeout"
    assert coletas["yahoo:^BVSP"] is None
    assert _situacoes(banco)["USDBRL=X"] is SituacaoAtivo.INDISPONIVEL
    assert banco.mercado.serie("yahoo:^BVSP")


def test_no_maximo_4_fontes_em_paralelo(banco, relogio):
    for i in range(5):
        banco.mercado.adicionar_fonte(f"Feed {i}", f"https://exemplo.invalid/{i}.xml")
    conc = Concorrencia(pausa=0.05)
    r = coletar_mercado(banco.mercado, _fontes(conc), relogio=relogio)
    assert r.sucessos == 12
    assert 2 <= conc.maximo <= 4


def test_retencao_ao_fim_da_coleta(banco, relogio):
    banco.mercado.gravar_cotacoes("bcb:432", [Ponto(date(2020, 1, 2), 100000)])
    fonte = banco.mercado.adicionar_fonte("Feed ficticio", "https://exemplo.invalid/feed.xml")
    antiga = AGORA - timedelta(days=40)
    banco.mercado.gravar_noticias(
        fonte.id, [NovaNoticia("Manchete antiga", "https://exemplo.invalid/velha", antiga)]
    )
    r = coletar_mercado(banco.mercado, _fontes(), relogio=relogio)
    assert (r.noticias_apagadas, r.cotacoes_apagadas) == (1, 1)
    assert banco.mercado.serie("bcb:432", desde=date(2020, 1, 1))[0].data == date(2026, 12, 2)


def test_gancho_que_falha_nao_derruba_a_coleta(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)

    def quebra(_r):
        raise ValueError(SEGREDO_FICTICIO)

    r = coletar_mercado(banco.mercado, _fontes(), apos_coleta=quebra, relogio=relogio)
    assert r.sucessos == 7
    assert "excecao:valueerror" in caplog.text
    assert SEGREDO_FICTICIO not in caplog.text


def test_indicadores_cobrem_todos_os_do_bcb(banco, relogio):
    coletar_mercado(banco.mercado, _fontes(), relogio=relogio)
    assert {i.serie for i in INDICADORES_BCB} <= set(_coletas(banco))


# ----------------------------------------------------------- tarefa da fila


def test_tarefa_concluida_com_fontes(banco, relogio):
    tid = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    tarefa = banco.fila.reivindicar()
    assert tarefa is not None and tarefa.id == tid
    assert processar_tarefa_coleta(banco.fila, banco.mercado, tarefa, _fontes(), relogio=relogio)
    assert banco.fila.obter_tarefa(tid).status is StatusTarefa.CONCLUIDA


def test_tarefa_sem_fontes_falha_com_codigo(banco, relogio):
    tid = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    tarefa = banco.fila.reivindicar()
    # Falha definitiva: devolve True (sem pausa de falha no worker) e sem novas tentativas.
    assert processar_tarefa_coleta(banco.fila, banco.mercado, tarefa, None)
    t = banco.fila.obter_tarefa(tid)
    assert t.erro == CODIGO_FONTES_NAO_CONFIGURADAS
    assert t.status is StatusTarefa.FALHOU
    assert t.tentativas == 1
    assert banco.mercado.listar_coletas() == []
    assert banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO) != tid  # libera novo pedido


def test_erro_do_banco_na_coleta_vira_codigo_da_tarefa(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)

    class RepoQuebrado:
        def __getattr__(self, _nome):
            def falha(*_a, **_k):
                raise sqlite3.OperationalError(SEGREDO_FICTICIO)

            return falha

    tid = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    tarefa = banco.fila.reivindicar()
    assert not processar_tarefa_coleta(banco.fila, RepoQuebrado(), tarefa, _fontes())
    assert banco.fila.obter_tarefa(tid).erro == "excecao:operationalerror"
    assert SEGREDO_FICTICIO not in caplog.text
