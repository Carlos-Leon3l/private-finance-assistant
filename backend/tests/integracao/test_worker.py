"""Worker da fila (RF-07, RNF-01, RNF-04). Somente dados falsos."""

import logging
import signal
from datetime import UTC, date, datetime, timedelta

import pytest

from assistente import worker
from assistente.adaptadores.ia.falsa import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.transacao import Estado
from assistente.portas.fila import StatusTarefa
from assistente.portas.repositorio import NovaTransacao

DESCRICAO = "SORVETERIA FICTICIA OMEGA"
# Sem coletores reais nem redator real: nenhum teste do `main` acessa a rede.
SEM_MERCADO = {"fabrica_fontes": lambda: None, "fabrica_redator": lambda _config: None}


class RelogioFalso:
    def __init__(self) -> None:
        self.agora = datetime(2026, 1, 1, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.agora

    def avancar(self, **delta: float) -> None:
        self.agora += timedelta(**delta)


@pytest.fixture
def relogio():
    return RelogioFalso()


@pytest.fixture
def caminho(tmp_path):
    return tmp_path / "w.db"


@pytest.fixture
def banco(caminho, relogio):
    b = abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio)
    yield b
    b.fechar()


def _transacoes(banco, n: int) -> list[int]:
    conta = banco.contas.obter_ou_criar_conta("0001", None, "Worker")
    imp = banco.importacoes.criar_importacao(conta.id, "csv", "arq-worker")
    ids = []
    for i in range(n):
        tid, _ = banco.transacoes.inserir_se_nova(
            NovaTransacao(
                conta_id=conta.id,
                importacao_id=imp.id,
                formato="csv",
                data=date(2026, 1, 3),
                descricao=f"{DESCRICAO} {i}",
                descricao_hash=f"dh{i}",
                descricao_regra="SORVETERIA FICTICIA OMEGA",
                valor_centavos=-(i + 1) * 251,
                hash_unico=f"w-{i}",
            )
        )
        ids.append(tid)
    return ids


def test_uma_vez_processa_ate_esvaziar(banco):
    ids = _transacoes(banco, 23)
    banco.fila.enfileirar(ids)
    dormidas: list[float] = []
    n = worker.executar(banco, ClassificadorFalso(), uma_vez=True, dormir=dormidas.append)
    assert n == 3
    assert dormidas == []
    assert banco.fila.contar_tarefas(StatusTarefa.CONCLUIDA) == 3
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


def test_laco_dorme_quando_ocioso_e_para_ao_pedido(banco):
    ids = _transacoes(banco, 2)
    banco.fila.enfileirar_lote(ids)
    parada = worker.Parada()
    dormidas: list[float] = []

    def dormir(segundos: float) -> None:
        dormidas.append(segundos)
        if len(dormidas) == 2:
            parada.pedir(signal.SIGTERM, None)

    n = worker.executar(banco, ClassificadorFalso(), intervalo=0.25, dormir=dormir, parar=parada)
    assert n == 1
    assert dormidas == [0.25, 0.25]


def test_ctrl_c_encerra_sem_erro(banco):
    def dormir(_s: float) -> None:
        raise KeyboardInterrupt

    assert worker.executar(banco, ClassificadorFalso(), dormir=dormir) == 0


def test_morto_no_meio_e_reiniciado_conclui(banco, relogio):
    ids = _transacoes(banco, 4)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    banco.fila.reivindicar()  # worker anterior morreu com a tarefa em processando

    assert worker.executar(banco, ClassificadorFalso(), uma_vez=True, relogio=relogio) == 0
    relogio.avancar(minutes=11)
    assert worker.executar(banco, ClassificadorFalso(), uma_vez=True, relogio=relogio) == 1
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.CONCLUIDA
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


def test_ia_offline_tres_tentativas_falhou(banco, relogio):
    ids = _transacoes(banco, 3)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    ia = ClassificadorFalso(modo="offline")
    parada = worker.Parada()

    def dormir(segundos: float) -> None:
        relogio.avancar(seconds=segundos)
        if banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.FALHOU:
            parada.pedir()

    worker.executar(banco, ia, intervalo=30, dormir=dormir, relogio=relogio, parar=parada)
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert ia.chamadas == 3
    assert tarefa.status is StatusTarefa.FALHOU and tarefa.tentativas == 3
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.SEM_CATEGORIA}


def test_erro_inesperado_no_laco_nao_derruba_o_worker(banco, caplog, monkeypatch):
    chamadas = []

    def quebra(*_a, **_k):
        chamadas.append(1)
        if len(chamadas) == 1:
            raise RuntimeError(DESCRICAO)
        return False

    monkeypatch.setattr(worker, "processar_proxima_tarefa", quebra)
    caplog.set_level(logging.DEBUG)
    worker.executar(banco, ClassificadorFalso(), uma_vez=True)
    assert "excecao:runtimeerror" in caplog.text
    assert DESCRICAO not in caplog.text


def test_main_uma_vez_com_config_do_ambiente(caminho, relogio, monkeypatch, caplog):
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio) as b:
        ids = _transacoes(b, 12)
        b.fila.enfileirar(ids)
    monkeypatch.setenv("ASSISTENTE_DB_PATH", str(caminho))
    monkeypatch.setenv("ASSISTENTE_SEGREDO", "segredo-de-teste")
    recebidos = []

    def fabrica(url: str, modelo: str) -> ClassificadorFalso:
        recebidos.append((url, modelo))
        return ClassificadorFalso(modo="parcial", n_corretos=5)

    caplog.set_level(logging.DEBUG)
    anterior = (signal.getsignal(signal.SIGTERM), signal.getsignal(signal.SIGINT))
    assert worker.main(["--uma-vez"], fabrica_ia=fabrica, relogio=relogio, **SEM_MERCADO) == 0
    assert (signal.getsignal(signal.SIGTERM), signal.getsignal(signal.SIGINT)) == anterior
    assert len(recebidos) == 1

    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio) as b:
        assert b.fila.contar_tarefas(StatusTarefa.CONCLUIDA) == 2
        estados = [r.estado for r in b.transacoes.por_ids(ids)]
    assert estados.count(Estado.CLASSIFICADA) == 7  # 5 do 1o lote + 2 do 2o
    assert estados.count(Estado.PENDENTE_REVISAO) == 5
    mensagens = " | ".join(caplog.messages)
    assert DESCRICAO not in mensagens and "-251" not in mensagens


def test_intervalo_invalido(monkeypatch):
    with pytest.raises(SystemExit):
        worker.main(["--intervalo", "0"])


def test_main_ctrl_c_pede_parada_cooperativa(caminho, relogio, monkeypatch):
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio) as b:
        ids = _transacoes(b, 3)
        b.fila.enfileirar_lote(ids)
    monkeypatch.setenv("ASSISTENTE_DB_PATH", str(caminho))
    monkeypatch.setenv("ASSISTENTE_SEGREDO", "segredo-de-teste")

    class CtrlCNoMeio(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            signal.getsignal(signal.SIGINT)(signal.SIGINT, None)  # Ctrl+C durante a tarefa
            return super().classificar(itens, categorias_por_sinal)

    dormidas: list[float] = []
    ia = CtrlCNoMeio()
    assert (
        worker.main(
            [], fabrica_ia=lambda *_: ia, dormir=dormidas.append, relogio=relogio, **SEM_MERCADO
        )
        == 0
    )
    assert dormidas == []  # saiu sem esperar a proxima iteracao
    with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio) as b:
        assert {r.estado for r in b.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


def test_pausa_apos_falha_evita_disparo_em_cascata_entre_lotes(banco, relogio):
    ids = _transacoes(banco, 6)
    banco.fila.enfileirar_lote(ids[:3])
    banco.fila.enfileirar_lote(ids[3:])
    ia = ClassificadorFalso(modo="timeout")
    parada = worker.Parada()
    dormidas: list[float] = []

    def dormir(segundos: float) -> None:
        dormidas.append(segundos)
        parada.pedir()

    n = worker.executar(
        banco, ia, intervalo=30, pausa_falha=5.0, dormir=dormir, relogio=relogio, parar=parada
    )
    assert n == 1
    assert ia.chamadas == 1  # pausou antes de reivindicar o 2o lote no mesmo instante
    assert dormidas == [5.0]
