"""Fila de tarefas no SQLite (RF-07, RF-05.5, RNF-01). Somente dados falsos."""

import os
import sqlite3
import subprocess
import sys
import threading
import time
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.fila import (
    CODIGO_ERRO_INVALIDO,
    TIPO_COLETAR_MERCADO,
    StatusTarefa,
    TarefaObsoleta,
    sanitizar_codigo_erro,
)
from assistente.portas.repositorio import NovaTransacao

RAIZ = Path(__file__).resolve().parents[3]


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
    return tmp_path / "t.db"


@pytest.fixture
def banco(caminho, relogio):
    b = abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


def _transacoes(banco, n: int, prefixo: str = "t") -> list[int]:
    conta = banco.contas.obter_ou_criar_conta("0001", None, "Fila")
    imp = banco.importacoes.criar_importacao(conta.id, "csv", f"arq-{prefixo}")
    ids = []
    for i in range(n):
        tid, _ = banco.transacoes.inserir_se_nova(
            NovaTransacao(
                conta_id=conta.id,
                importacao_id=imp.id,
                formato="csv",
                data=date(2026, 1, 1),
                descricao=f"LOJA {i}",
                descricao_hash=f"dh{i}",
                descricao_regra="LOJA",
                valor_centavos=-(i + 1),
                hash_unico=f"{prefixo}-{i}",
            )
        )
        ids.append(tid)
    return ids


def _estados(banco, ids) -> set[Estado]:
    return {t.estado for t in banco.transacoes.por_ids(ids)}


def test_enfileirar_marca_na_fila_e_ignora_ativos(banco):
    ids = _transacoes(banco, 4)
    tarefa_id = banco.fila.enfileirar_lote(ids[:3])
    assert tarefa_id is not None
    assert _estados(banco, ids[:3]) == {Estado.NA_FILA}
    assert _estados(banco, ids[3:]) == {Estado.SEM_CATEGORIA}
    assert banco.fila.enfileirar_lote(ids[:3]) is None
    outra = banco.fila.enfileirar_lote(ids)
    assert banco.fila.obter_tarefa(outra).itens == (ids[3],)
    assert banco.fila.ids_em_tarefas_ativas() == set(ids)
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE and tarefa.tentativas == 0
    assert tarefa.itens == tuple(ids[:3])


def test_enfileirar_ignora_transacoes_com_origem(banco):
    ids = _transacoes(banco, 4)
    mercado = banco.categorias.obter_por_nome("Mercado").id
    # Regra/usuario aplicados entre a selecao (aplicacao) e o enfileiramento.
    banco.transacoes.atualizar_categoria_se_nao_usuario(
        ids[0], mercado, Origem.REGRA, Estado.CLASSIFICADA
    )
    banco.transacoes.atualizar_categoria(ids[1], mercado, Origem.USUARIO, Estado.CLASSIFICADA)

    tarefa_id = banco.fila.enfileirar_lote([*ids, 9999])  # 9999 inexistente: ignorado
    assert banco.fila.obter_tarefa(tarefa_id).itens == tuple(ids[2:])
    assert _estados(banco, ids[:2]) == {Estado.CLASSIFICADA}
    assert _estados(banco, ids[2:]) == {Estado.NA_FILA}
    assert banco.fila.enfileirar_lote(ids[:2]) is None
    assert banco.fila.enfileirar(ids[:2]) == []
    assert banco.fila.contar_tarefas() == 1


def test_lote_maximo_e_divisao(banco):
    ids = _transacoes(banco, 23)
    with pytest.raises(ValueError):
        banco.fila.enfileirar_lote(ids[:11])
    tarefas = banco.fila.enfileirar(ids + ids[:2])
    assert [len(banco.fila.obter_tarefa(t).itens) for t in tarefas] == [10, 10, 3]
    assert banco.fila.enfileirar(ids) == []
    assert banco.fila.contar_tarefas(StatusTarefa.PENDENTE) == 3


def test_reivindicar_incrementa_tentativas_e_registra_horario(banco, relogio):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    tarefa = banco.fila.reivindicar()
    assert tarefa.id == tarefa_id
    assert tarefa.status is StatusTarefa.PROCESSANDO
    assert tarefa.tentativas == 1
    assert tarefa.reivindicada_em == relogio.agora
    assert tarefa.itens == tuple(ids)
    assert banco.fila.reivindicar() is None
    banco.fila.concluir(tarefa)
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.CONCLUIDA


def test_tres_falhas_com_esperas_e_itens_sem_categoria(banco, relogio):
    ids = _transacoes(banco, 3)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    tarefa = banco.fila.reivindicar()
    assert banco.fila.registrar_falha(tarefa, "timeout") is StatusTarefa.PENDENTE
    assert banco.fila.obter_tarefa(tarefa_id).erro == "timeout"
    relogio.avancar(seconds=29)
    assert banco.fila.reivindicar() is None
    relogio.avancar(seconds=1)
    tarefa = banco.fila.reivindicar()
    assert tarefa.tentativas == 2

    assert banco.fila.registrar_falha(tarefa, "http_503") is StatusTarefa.PENDENTE
    relogio.avancar(seconds=119)
    assert banco.fila.reivindicar() is None
    relogio.avancar(seconds=1)
    tarefa = banco.fila.reivindicar()
    assert tarefa.tentativas == 3

    # Uma transacao recebeu regra enquanto isso: nao volta para sem_categoria.
    mercado = banco.categorias.obter_por_nome("Mercado").id
    banco.transacoes.atualizar_categoria_se_nao_usuario(
        ids[0], mercado, Origem.REGRA, Estado.CLASSIFICADA
    )

    assert banco.fila.registrar_falha(tarefa, "http_503") is StatusTarefa.FALHOU
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.FALHOU and tarefa.erro == "http_503"
    assert _estados(banco, ids[1:]) == {Estado.SEM_CATEGORIA}
    assert _estados(banco, ids[:1]) == {Estado.CLASSIFICADA}
    relogio.avancar(hours=1)
    assert banco.fila.reivindicar() is None
    # Itens de tarefa que falhou podem ser reenfileirados.
    assert banco.fila.ids_em_tarefas_ativas() == set()
    assert banco.fila.enfileirar_lote(ids[1:]) is not None


def test_json_invalido_uma_nova_tentativa_depois_revisao(banco):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    tarefa = banco.fila.reivindicar()
    assert banco.fila.registrar_json_invalido(tarefa) is StatusTarefa.PENDENTE
    tarefa = banco.fila.reivindicar()
    assert tarefa.falhas_json_invalido == 1
    assert banco.fila.registrar_json_invalido(tarefa) is StatusTarefa.CONCLUIDA
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.CONCLUIDA
    assert tarefa.erro == "json_invalido" and tarefa.falhas_json_invalido == 2
    assert _estados(banco, ids) == {Estado.PENDENTE_REVISAO}


def test_presa_volta_para_pendente_ou_falha(banco, relogio):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    banco.fila.reivindicar()  # tentativa 1 "derruba o worker"

    relogio.avancar(minutes=10)
    assert banco.fila.recuperar_presas() == 0  # exatamente 10 min ainda nao e presa
    relogio.avancar(seconds=1)
    assert banco.fila.recuperar_presas() == 1
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE and tarefa.reivindicada_em is None

    for _ in range(2):  # tentativas 2 e 3 tambem derrubam o worker
        assert banco.fila.reivindicar().id == tarefa_id
        relogio.avancar(minutes=11)
        assert banco.fila.recuperar_presas() == 1

    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.FALHOU and tarefa.tentativas == 3
    assert tarefa.erro == "presa"
    assert _estados(banco, ids) == {Estado.SEM_CATEGORIA}
    assert banco.fila.reivindicar() is None


def test_recuperar_presas_com_agora_explicito(banco, relogio):
    tarefa_id = banco.fila.enfileirar_lote(_transacoes(banco, 1))
    banco.fila.reivindicar()
    assert banco.fila.recuperar_presas(relogio.agora + timedelta(minutes=5)) == 0
    assert banco.fila.recuperar_presas(relogio.agora + timedelta(minutes=15)) == 1
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.PENDENTE


def test_resultado_de_tarefa_ja_concluida_e_recusado(banco):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    tarefa = banco.fila.reivindicar()
    banco.fila.concluir(tarefa)
    antes = banco.fila.obter_tarefa(tarefa_id)
    with pytest.raises(TarefaObsoleta):
        banco.fila.registrar_falha(tarefa, "timeout")
    with pytest.raises(TarefaObsoleta):
        banco.fila.registrar_json_invalido(tarefa)
    with pytest.raises(TarefaObsoleta):
        banco.fila.concluir(tarefa)
    assert banco.fila.obter_tarefa(tarefa_id) == antes
    assert banco.fila.reivindicar() is None
    with pytest.raises(TarefaObsoleta):
        banco.fila.concluir(banco.fila.obter_tarefa(tarefa_id))


def test_worker_atrasado_apos_recuperar_presa_e_recusado(banco, relogio):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    atrasada = banco.fila.reivindicar()
    relogio.avancar(minutes=11)
    assert banco.fila.recuperar_presas() == 1

    # Ainda pendente (devolvida): o worker antigo nao pode concluir nem falhar.
    with pytest.raises(TarefaObsoleta):
        banco.fila.concluir(atrasada)
    nova = banco.fila.reivindicar()
    assert nova.id == tarefa_id and nova.tentativas == 2
    # Reivindicada por outro worker: a reivindicacao antiga continua invalida.
    with pytest.raises(TarefaObsoleta):
        banco.fila.registrar_falha(atrasada, "timeout")
    with pytest.raises(TarefaObsoleta):
        banco.fila.registrar_json_invalido(atrasada)
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.PROCESSANDO
    assert _estados(banco, ids) == {Estado.NA_FILA}
    banco.fila.concluir(nova)
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.CONCLUIDA


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [
        ("timeout", "timeout"),
        ("HTTP_503", "http_503"),
        ("excecao:TimeoutError", "excecao:timeouterror"),
        ("Mercado Bom Preco R$ 12,34", CODIGO_ERRO_INVALIDO),
        ('{"categoria": "x"}', CODIGO_ERRO_INVALIDO),
        ("", CODIGO_ERRO_INVALIDO),
        ("pão", CODIGO_ERRO_INVALIDO),
        ("a" * 60, "a" * 40),
    ],
)
def test_sanitizar_codigo_erro(bruto, esperado):
    assert sanitizar_codigo_erro(bruto) == esperado


def test_erro_gravado_sempre_sanitizado(banco):
    tarefa_id = banco.fila.enfileirar_lote(_transacoes(banco, 1))
    banco.fila.registrar_falha(banco.fila.reivindicar(), "resposta: LOJA 0 valor -1")
    assert banco.fila.obter_tarefa(tarefa_id).erro == CODIGO_ERRO_INVALIDO
    # Defesa no banco: CHECK recusa texto livre mesmo vindo por fora do adaptador.
    with pytest.raises(sqlite3.IntegrityError):
        banco.conexao.execute("UPDATE tarefas SET erro = 'LOJA 0 -1' WHERE id = ?", (tarefa_id,))


def test_listar_tarefas_por_status(banco):
    ids = _transacoes(banco, 3)
    t1 = banco.fila.enfileirar_lote(ids[:1])
    t2 = banco.fila.enfileirar_lote(ids[1:])
    banco.fila.reivindicar()
    assert [t.id for t in banco.fila.listar_tarefas(StatusTarefa.PROCESSANDO)] == [t1]
    assert [t.id for t in banco.fila.listar_tarefas(StatusTarefa.PENDENTE)] == [t2]
    assert [len(t.itens) for t in banco.fila.listar_tarefas()] == [1, 2]
    assert banco.fila.contar_tarefas() == 2


def test_listar_e_reivindicar_por_tipo(banco):
    classif = banco.fila.enfileirar_lote(_transacoes(banco, 1))
    coleta = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    assert [t.id for t in banco.fila.listar_tarefas(tipo=TIPO_COLETAR_MERCADO)] == [coleta]
    assert [t.id for t in banco.fila.listar_tarefas(tipo="classificar")] == [classif]
    assert banco.fila.listar_tarefas(StatusTarefa.PROCESSANDO, TIPO_COLETAR_MERCADO) == []
    # Com `tipo`, pula a classificacao mais antiga; sem `tipo`, a ordem por id continua.
    reivindicada = banco.fila.reivindicar(tipo=TIPO_COLETAR_MERCADO)
    assert reivindicada is not None and reivindicada.id == coleta
    assert banco.fila.reivindicar(tipo=TIPO_COLETAR_MERCADO) is None
    seguinte = banco.fila.reivindicar()
    assert seguinte is not None and seguinte.id == classif


def test_duas_threads_nunca_reivindicam_a_mesma_tarefa(caminho, banco):
    total = 40
    for tid in _transacoes(banco, total):
        banco.fila.enfileirar_lote([tid])

    barreira = threading.Barrier(4)
    obtidas: list[list[int]] = [[] for _ in range(4)]
    erros: list[BaseException] = []

    def trabalhar(indice: int) -> None:
        try:
            with abrir_banco(
                caminho, segredo="segredo-de-teste", semear=False, usuario_id=1
            ) as proprio:
                barreira.wait()
                while (tarefa := proprio.fila.reivindicar()) is not None:
                    obtidas[indice].append(tarefa.id)
                    proprio.fila.concluir(tarefa)
        except BaseException as erro:  # pragma: no cover - relatado abaixo
            erros.append(erro)

    threads = [threading.Thread(target=trabalhar, args=(i,)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=60)
    assert not erros
    todas = [i for lista in obtidas for i in lista]
    assert len(todas) == len(set(todas)) == total
    assert banco.fila.contar_tarefas(StatusTarefa.CONCLUIDA) == total


_SCRIPT_WORKER = """
import os, sys, time
from pathlib import Path
from assistente.adaptadores.sqlite import abrir_banco
caminho, sinal = sys.argv[1], Path(sys.argv[2])
banco = abrir_banco(caminho, segredo="segredo-de-teste", semear=False, usuario_id=1)
(sinal.parent / f"pronto-{os.getpid()}").write_text("ok")
while not sinal.exists():
    time.sleep(0.01)
while (tarefa := banco.fila.reivindicar()) is not None:
    print(tarefa.id, flush=True)
    banco.fila.concluir(tarefa)
banco.fechar()
"""


def test_dois_processos_nunca_reivindicam_a_mesma_tarefa(tmp_path, caminho, banco):
    total = 60
    for tid in _transacoes(banco, total):
        banco.fila.enfileirar_lote([tid])

    sinal = tmp_path / "comecar"
    env = {**os.environ, "PYTHONPATH": str(RAIZ / "src")}
    processos = [
        subprocess.Popen(
            [sys.executable, "-c", _SCRIPT_WORKER, str(caminho), str(sinal)],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
        )
        for _ in range(2)
    ]
    limite = time.monotonic() + 60
    while len(list(tmp_path.glob("pronto-*"))) < 2 and time.monotonic() < limite:
        time.sleep(0.01)
    sinal.write_text("ok")
    saidas = []
    for p in processos:
        saida, erro = p.communicate(timeout=120)
        assert p.returncode == 0, erro[-500:]
        saidas.append([int(linha) for linha in saida.split()])
    todas = saidas[0] + saidas[1]
    assert len(todas) == len(set(todas)) == total
    assert banco.fila.contar_tarefas(StatusTarefa.CONCLUIDA) == total


# ------------------------------------------------------- enfileirar_tarefa (Fase 2)


def test_enfileirar_tarefa_idempotente_enquanto_ativa(banco):
    from assistente.portas.fila import TIPO_COLETAR_MERCADO

    primeira = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    assert banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO) == primeira
    tarefa = banco.fila.obter_tarefa(primeira)
    assert tarefa.tipo == TIPO_COLETAR_MERCADO
    assert tarefa.status is StatusTarefa.PENDENTE and tarefa.itens == ()

    reivindicada = banco.fila.reivindicar()
    assert reivindicada.id == primeira
    assert banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO) == primeira  # processando

    banco.fila.concluir(reivindicada)
    nova = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
    assert nova != primeira
    assert banco.fila.contar_tarefas() == 2


def test_enfileirar_tarefa_apos_falha_definitiva_cria_outra(banco, relogio):
    from assistente.portas.fila import MAX_TENTATIVAS

    primeira = banco.fila.enfileirar_tarefa("coletar_mercado")
    for _ in range(MAX_TENTATIVAS):
        tarefa = banco.fila.reivindicar()
        assert tarefa is not None and tarefa.id == primeira
        banco.fila.registrar_falha(tarefa, "timeout")
        relogio.avancar(minutes=5)
    assert banco.fila.obter_tarefa(primeira).status is StatusTarefa.FALHOU
    assert banco.fila.enfileirar_tarefa("coletar_mercado") != primeira


@pytest.mark.parametrize("tipo", ["classificar", "", "Coletar", "coletar mercado", "a" * 41, 3])
def test_enfileirar_tarefa_rejeita_tipo_invalido(banco, tipo):
    with pytest.raises(ValueError):
        banco.fila.enfileirar_tarefa(tipo)
    assert banco.fila.contar_tarefas() == 0


def test_enfileirar_tarefa_nao_mexe_em_classificar(banco):
    ids = _transacoes(banco, 3)
    criadas = banco.fila.enfileirar(ids)
    coleta = banco.fila.enfileirar_tarefa("coletar_mercado")
    assert coleta not in criadas
    assert banco.fila.ids_em_tarefas_ativas() == set(ids)
    assert banco.fila.enfileirar(ids) == []


def test_enfileirar_tarefa_concorrente_cria_uma_so(caminho, relogio):
    abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1).fechar()
    barreira = threading.Barrier(6)
    resultados: list[int] = []

    def pedir() -> None:
        with abrir_banco(caminho, segredo="segredo-de-teste", relogio=relogio, usuario_id=1) as b:
            barreira.wait()
            resultados.append(b.fila.enfileirar_tarefa("coletar_mercado"))

    threads = [threading.Thread(target=pedir) for _ in range(6)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert len(resultados) == 6 and len(set(resultados)) == 1
