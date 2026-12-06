"""Worker: despacho por tipo e agendador da coleta (RF-04). Fontes FALSAS, sem rede."""

import logging
import signal
from datetime import UTC, date, datetime

import pytest

from assistente import worker
from assistente.adaptadores.ia.falsa import ClassificadorFalso, RedatorFalso
from assistente.adaptadores.mercado import ClienteSeguro, FonteBCB, FonteRSS, FonteYahoo
from assistente.adaptadores.mercado.rede_segura import TIMEOUT_SEGUNDOS
from assistente.adaptadores.sqlite import abrir_banco
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.aplicacao.agendador import Agendador
from assistente.aplicacao.coletar_mercado import FontesMercado
from assistente.dominio.mercado import OrigemBriefing, Ponto
from assistente.portas.fila import TIPO_COLETAR_MERCADO, StatusTarefa
from assistente.portas.mercado import EscopoAtivo, NovaNoticia
from assistente.portas.repositorio import NovaTransacao


class Relogio:
    def __init__(self) -> None:
        self.agora = datetime(2026, 12, 4, 13, 0, tzinfo=UTC)  # sexta, 10:00 em Brasilia

    def __call__(self) -> datetime:
        return self.agora


class FontesFalsas:
    def __init__(self) -> None:
        self.chamadas = 0
        self.tickers: list[str] = []

    def buscar_indicador(self, sgs: int, ultimas: int) -> list[Ponto]:
        self.chamadas += 1
        return [Ponto(date(2026, 12, 3), 150000)]

    def buscar_cotacoes(self, ticker: str, intervalo: str) -> list[Ponto]:
        self.chamadas += 1
        self.tickers.append(ticker)
        return [Ponto(date(2026, 12, 3), 1_000_000)]

    def buscar_noticias(self, url: str) -> list[NovaNoticia]:
        self.chamadas += 1
        return []


@pytest.fixture
def relogio():
    return Relogio()


@pytest.fixture
def banco(tmp_path, relogio):
    b = abrir_banco(tmp_path / "wc.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


def _fontes(falsas: FontesFalsas) -> FontesMercado:
    return FontesMercado(indicadores=falsas, cotacoes=falsas, noticias=falsas)


def _uma_transacao(banco) -> int:
    conta = banco.contas.obter_ou_criar_conta("0001", None, "Worker")
    imp = banco.importacoes.criar_importacao(conta.id, "csv", "arq-coleta")
    tid, _ = banco.transacoes.inserir_se_nova(
        NovaTransacao(
            conta_id=conta.id,
            importacao_id=imp.id,
            formato="csv",
            data=date(2026, 1, 3),
            descricao="SORVETERIA FICTICIA OMEGA",
            descricao_hash="dh-c",
            descricao_regra="SORVETERIA FICTICIA OMEGA",
            valor_centavos=-251,
            hash_unico="wc-1",
        )
    )
    return tid


def test_despacha_coleta_e_classificacao_por_tipo(banco, relogio):
    falsas = FontesFalsas()
    coleta = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    (classif,) = banco.fila.enfileirar([_uma_transacao(banco)])
    ganchos = []

    n = worker.executar(
        banco,
        ClassificadorFalso(),
        uma_vez=True,
        relogio=relogio,
        fontes=_fontes(falsas),
        apos_coleta=ganchos.append,
    )

    assert n == 2
    assert banco.fila.obter_tarefa(coleta).status is StatusTarefa.CONCLUIDA
    assert banco.fila.obter_tarefa(classif).status is StatusTarefa.CONCLUIDA
    assert falsas.chamadas == 7  # 4 BCB (com PTAX) + 3 ativos do seed
    assert len(ganchos) == 1
    assert banco.mercado.ultimo_sucesso() is not None


def _membro(banco, login: str) -> int:
    return AcessoSqlite(sessao=banco.sessao).usuarios.criar(login, None, "membro", "hash-f").id


def test_coleta_unica_busca_cada_ticker_uma_vez_entre_usuarios(banco, relogio):
    """RF-11: A e B tem ITUB4.SA na lista pessoal -> uma busca so; usuario desativado sai."""
    a, b, c = (_membro(banco, f"membro.{x}") for x in "abc")
    for uid in (a, b):
        banco.com_usuario(uid).mercado.adicionar_ativo(
            "ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL
        )
    banco.com_usuario(c).mercado.adicionar_ativo("BBAS3.SA", "BB", "acao", EscopoAtivo.PESSOAL)
    AcessoSqlite(sessao=banco.sessao).usuarios.atualizar(c, estado="desativado")
    falsas = FontesFalsas()
    banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)

    assert (
        worker.executar(
            banco, ClassificadorFalso(), uma_vez=True, relogio=relogio, fontes=_fontes(falsas)
        )
        == 1
    )

    assert sorted(falsas.tickers) == sorted(["^BVSP", "USDBRL=X", "^GSPC", "ITUB4.SA"])
    assert banco.mercado.ultima_data("yahoo:ITUB4.SA") == date(2026, 12, 3)
    # o briefing continua so com a casa
    assert [x.codigo for x in banco.mercado.listar_ativos()] == ["^BVSP", "USDBRL=X", "^GSPC"]


def _parar_apos(voltas: int):
    contagem: list[int] = []

    def parar() -> bool:
        contagem.append(1)
        return len(contagem) > voltas

    return parar


def test_sem_fontes_a_coleta_falha_de_vez_sem_pausa_e_o_laco_segue(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)
    coleta = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    (classif,) = banco.fila.enfileirar([_uma_transacao(banco)])
    dormidas: list[float] = []

    n = worker.executar(
        banco,
        ClassificadorFalso(),
        intervalo=1,
        pausa_falha=99,
        relogio=relogio,
        dormir=dormidas.append,
        parar=_parar_apos(3),
    )

    assert n == 2
    t = banco.fila.obter_tarefa(coleta)
    assert (t.status, t.erro, t.tentativas) == (StatusTarefa.FALHOU, "fontes_nao_configuradas", 1)
    assert banco.fila.obter_tarefa(classif).status is StatusTarefa.CONCLUIDA
    assert 99 not in dormidas  # sem pausa de falha atrasando a classificacao
    assert "fontes_nao_configuradas" in caplog.text


class IAQueNaoDeveSerChamada:
    def classificar(self, *_a, **_k):
        raise AssertionError("tipo desconhecido nao deve ir a IA")


def test_tipo_desconhecido_falha_de_vez_sem_concluir_em_silencio(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)
    tid = banco.fila.enfileirar_tarefa("tipo_ficticio")
    dormidas: list[float] = []

    n = worker.executar(
        banco,
        IAQueNaoDeveSerChamada(),
        intervalo=1,
        pausa_falha=99,
        relogio=relogio,
        dormir=dormidas.append,
        parar=_parar_apos(2),
    )

    assert n == 1
    t = banco.fila.obter_tarefa(tid)
    assert (t.status, t.erro, t.tentativas) == (StatusTarefa.FALHOU, "tipo_desconhecido", 1)
    assert 99 not in dormidas
    assert "tipo_desconhecido" in caplog.text


def test_agendador_no_laco_enfileira_uma_vez_e_coleta(banco, relogio):
    falsas = FontesFalsas()
    agendador = Agendador(banco.fila, banco.mercado, relogio)
    parar = _parar_apos(4)

    n = worker.executar(
        banco,
        ClassificadorFalso(),
        relogio=relogio,
        dormir=lambda _s: None,
        parar=parar,
        fontes=_fontes(falsas),
        agendador=agendador,
    )

    assert n == 1  # so a coleta do inicio (nunca houve sucesso)
    tarefas = banco.fila.listar_tarefas()
    assert [(t.tipo, t.status) for t in tarefas] == [(TIPO_COLETAR_MERCADO, StatusTarefa.CONCLUIDA)]


def test_main_liga_coleta_e_gera_briefing_apos_coleta(tmp_path, relogio, monkeypatch):
    caminho = tmp_path / "main.db"
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1) as b:
        b.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    monkeypatch.setenv("ASSISTENTE_DB_PATH", str(caminho))
    monkeypatch.setenv("ASSISTENTE_SEGREDO", "segredo-de-teste")
    falsas = FontesFalsas()
    redator = RedatorFalso()
    configs = []

    def fabrica_redator(config):
        configs.append(config)
        return redator

    assert (
        worker.main(
            ["--uma-vez"],
            fabrica_ia=lambda *_: ClassificadorFalso(),
            fabrica_fontes=lambda: _fontes(falsas),
            fabrica_redator=fabrica_redator,
            relogio=relogio,
        )
        == 0
    )

    assert falsas.chamadas == 7  # 4 BCB (com PTAX) + 3 ativos do seed
    assert redator.chamadas == 1
    assert len(configs) == 1
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1) as b:
        (tarefa,) = b.fila.listar_tarefas()
        assert tarefa.status is StatusTarefa.CONCLUIDA
        briefing = b.mercado.ultimo_briefing()
    assert briefing is not None and briefing.origem is OrigemBriefing.IA
    assert briefing.fatos["indicadores"]


def test_main_uma_vez_nao_liga_o_agendador(tmp_path, relogio, monkeypatch):
    caminho = tmp_path / "uma.db"
    monkeypatch.setenv("ASSISTENTE_DB_PATH", str(caminho))
    monkeypatch.setenv("ASSISTENTE_SEGREDO", "segredo-de-teste")
    falsas = FontesFalsas()
    worker.main(
        ["--uma-vez"],
        fabrica_ia=lambda *_: ClassificadorFalso(),
        fabrica_fontes=lambda: _fontes(falsas),
        fabrica_redator=lambda _c: None,
        relogio=relogio,
    )
    assert falsas.chamadas == 0
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1) as b:
        assert b.fila.listar_tarefas() == []


def test_main_continuo_liga_o_agendador_e_o_briefing(tmp_path, relogio, monkeypatch):
    caminho = tmp_path / "continuo.db"
    monkeypatch.setenv("ASSISTENTE_DB_PATH", str(caminho))
    monkeypatch.setenv("ASSISTENTE_SEGREDO", "segredo-de-teste")
    falsas = FontesFalsas()
    dormidas: list[float] = []

    def dormir(segundos: float) -> None:
        dormidas.append(segundos)
        signal.raise_signal(signal.SIGINT)  # pede a parada cooperativa

    worker.main(
        [],
        fabrica_ia=lambda *_: ClassificadorFalso(),
        fabrica_fontes=lambda: _fontes(falsas),
        fabrica_redator=lambda _c: RedatorFalso("inventa"),
        dormir=dormir,
        relogio=relogio,
    )

    assert falsas.chamadas == 7  # coleta do inicio (nunca houve sucesso)
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1) as b:
        briefing = b.mercado.ultimo_briefing()
    assert briefing is not None and briefing.origem is OrigemBriefing.DETERMINISTICO


def test_fontes_reais_usam_cliente_seguro_com_prazo():
    with ClienteSeguro() as rede:
        fontes = worker.criar_fontes_reais(rede)
        assert isinstance(fontes.indicadores, FonteBCB)
        assert isinstance(fontes.cotacoes, FonteYahoo)
        assert isinstance(fontes.noticias, FonteRSS)
    assert TIMEOUT_SEGUNDOS <= 10
