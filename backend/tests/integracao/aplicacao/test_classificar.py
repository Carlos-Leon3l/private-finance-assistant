"""Classificacao em lotes via fila (RF-05, RF-07, RNF-01). Somente dados falsos."""

import logging
import sqlite3
from datetime import UTC, date, datetime, timedelta

import pytest

from assistente.adaptadores.ia.falsa import CATEGORIA_INVENTADA, ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.classificar import (
    enfileirar_em_lotes,
    processar_proxima_tarefa,
    reprocessar,
)
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.fila import StatusTarefa
from assistente.portas.ia import ErroIA
from assistente.portas.repositorio import NovaTransacao

DESCRICAO_BASE = "PADARIA FICTICIA ZETA"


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
def banco(tmp_path, relogio):
    b = abrir_banco(tmp_path / "c.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


def _transacoes(banco, n: int, credito: bool = False, prefixo: str = "t") -> list[int]:
    conta = banco.contas.obter_ou_criar_conta("0001", None, "Classificar")
    imp = banco.importacoes.criar_importacao(conta.id, "csv", f"arq-{prefixo}")
    ids = []
    for i in range(n):
        tid, _ = banco.transacoes.inserir_se_nova(
            NovaTransacao(
                conta_id=conta.id,
                importacao_id=imp.id,
                formato="csv",
                data=date(2026, 1, 2),
                descricao=f"{DESCRICAO_BASE} {prefixo} {i}",
                descricao_hash=f"dh-{prefixo}-{i}",
                descricao_regra="PADARIA FICTICIA ZETA",
                valor_centavos=(i + 1) * 137 if credito else -(i + 1) * 137,
                hash_unico=f"{prefixo}-{i}",
            )
        )
        ids.append(tid)
    return ids


def _cat(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


def _processar(banco, ia) -> bool:
    return processar_proxima_tarefa(banco, banco.fila, ia)


def test_lote_classificado_com_origem_ia_e_categorias_permitidas(banco):
    debitos = _transacoes(banco, 2)
    creditos = _transacoes(banco, 1, credito=True, prefixo="c")
    banco.categorias.desativar(_cat(banco, "Lazer"))
    tarefa_id = banco.fila.enfileirar_lote(debitos + creditos)
    ia = ClassificadorFalso(respostas={debitos[0]: "Mercado", creditos[0]: "Salário e Renda"})

    assert _processar(banco, ia) is True
    assert _processar(banco, ia) is False  # fila vazia
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.CONCLUIDA

    permitidas = ia.ultima_requisicao.categorias_por_sinal
    assert "Mercado" in permitidas[Sinal.DEBITO]
    assert "Lazer" not in permitidas[Sinal.DEBITO]  # inativa
    assert "Salário e Renda" not in permitidas[Sinal.DEBITO]
    assert "Investimentos" in permitidas[Sinal.DEBITO]  # neutra
    assert "Mercado" not in permitidas[Sinal.CREDITO]
    assert "Investimentos" in permitidas[Sinal.CREDITO]

    t0, t1, c0 = banco.transacoes.por_ids([*debitos, *creditos])
    assert (t0.categoria_id, t0.origem, t0.estado) == (
        _cat(banco, "Mercado"),
        Origem.IA,
        Estado.CLASSIFICADA,
    )
    assert t0.confianca == pytest.approx(0.9)
    assert t1.estado is Estado.CLASSIFICADA and t1.origem is Origem.IA
    assert c0.categoria_id == _cat(banco, "Salário e Renda")


def test_sete_validos_e_tres_inventados(banco):
    ids = _transacoes(banco, 10)
    banco.fila.enfileirar_lote(ids)
    _processar(banco, ClassificadorFalso(modo="parcial", n_corretos=7))
    registros = banco.transacoes.por_ids(ids)
    assert [r.estado for r in registros] == [Estado.CLASSIFICADA] * 7 + [
        Estado.PENDENTE_REVISAO
    ] * 3
    for r in registros[7:]:
        assert r.categoria_id is None and r.origem is None and r.sugestao_categoria_id is None
    assert banco.fila.contar_tarefas(StatusTarefa.CONCLUIDA) == 1


def test_categoria_inventada_alimentacao_e_incompativel_vao_para_revisao(banco):
    debitos = _transacoes(banco, 3)
    creditos = _transacoes(banco, 1, credito=True, prefixo="c")
    banco.fila.enfileirar_lote(debitos + creditos)
    ia = ClassificadorFalso(
        respostas={
            debitos[0]: "Alimentação",  # inventada pelo modelo no teste de fumaca
            debitos[1]: "  SAUDE ",  # mesmo nome sem acento/maiusculas: vale
            debitos[2]: "Mercado",
            creditos[0]: "Mercado",  # saida para um credito: fora da lista
        }
    )
    _processar(banco, ia)
    d0, d1, d2, c0 = banco.transacoes.por_ids(debitos + creditos)
    assert d0.estado is Estado.PENDENTE_REVISAO and d0.categoria_id is None
    assert d1.estado is Estado.CLASSIFICADA and d1.categoria_id == _cat(banco, "Saúde")
    assert d2.estado is Estado.CLASSIFICADA
    assert c0.estado is Estado.PENDENTE_REVISAO and c0.categoria_id is None


def test_confianca_baixa_vai_para_revisao_com_sugestao(banco):
    ids = _transacoes(banco, 2)
    banco.fila.enfileirar_lote(ids)
    _processar(banco, ClassificadorFalso(respostas={ids[0]: "Mercado"}, confianca=0.59))
    r = banco.transacoes.obter(ids[0])
    assert r.estado is Estado.PENDENTE_REVISAO
    assert r.categoria_id is None and r.origem is None
    assert r.sugestao_categoria_id == _cat(banco, "Mercado")
    assert r.confianca == pytest.approx(0.59)


def test_item_ausente_na_resposta_vai_para_revisao(banco):
    ids = _transacoes(banco, 3)
    banco.fila.enfileirar_lote(ids)

    class SoPrimeiro(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            return super().classificar(itens, categorias_por_sinal)[:1]

    _processar(banco, SoPrimeiro())
    estados = [r.estado for r in banco.transacoes.por_ids(ids)]
    assert estados == [Estado.CLASSIFICADA, Estado.PENDENTE_REVISAO, Estado.PENDENTE_REVISAO]


def test_regra_e_usuario_aplicados_durante_a_fila_vencem(banco):
    ids = _transacoes(banco, 3)
    banco.fila.enfileirar_lote(ids)
    moradia, compras = _cat(banco, "Moradia"), _cat(banco, "Compras")
    banco.transacoes.atualizar_categoria_se_nao_usuario(
        ids[0], moradia, Origem.REGRA, Estado.CLASSIFICADA
    )
    banco.transacoes.atualizar_categoria(ids[1], compras, Origem.USUARIO, Estado.CLASSIFICADA)

    _processar(banco, ClassificadorFalso(respostas={i: "Mercado" for i in ids}))
    r0, r1, r2 = banco.transacoes.por_ids(ids)
    assert (r0.categoria_id, r0.origem) == (moradia, Origem.REGRA)
    assert (r1.categoria_id, r1.origem) == (compras, Origem.USUARIO)
    assert (r2.categoria_id, r2.origem) == (_cat(banco, "Mercado"), Origem.IA)


def test_ia_offline_tres_tentativas_falhou_e_itens_sem_categoria(banco, relogio):
    ids = _transacoes(banco, 3)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    ia = ClassificadorFalso(modo="offline")

    assert _processar(banco, ia) is True
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.PENDENTE
    assert _processar(banco, ia) is False  # espera de 30 s ainda nao passou
    relogio.avancar(seconds=31)
    assert _processar(banco, ia) is True
    relogio.avancar(seconds=60)
    assert _processar(banco, ia) is False  # espera de 2 min
    relogio.avancar(seconds=61)
    assert _processar(banco, ia) is True

    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert ia.chamadas == 3
    assert tarefa.status is StatusTarefa.FALHOU
    assert tarefa.tentativas == 3
    assert tarefa.erro == "rede"
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.SEM_CATEGORIA}
    relogio.avancar(minutes=10)
    assert _processar(banco, ia) is False


@pytest.mark.parametrize("codigo", ["timeout", "http_503"])
def test_falha_transitoria_reagenda_com_codigo(banco, codigo):
    ids = _transacoes(banco, 1)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    class Falha(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            raise ErroIA(codigo)

    _processar(banco, Falha())
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE and tarefa.erro == codigo
    assert banco.transacoes.obter(ids[0]).estado is Estado.NA_FILA


def test_excecao_inesperada_vira_codigo_sanitizado(banco):
    ids = _transacoes(banco, 1)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    class Quebrada(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            raise RuntimeError(itens[0].descricao)  # mensagem com dado: nao pode vazar

    _processar(banco, Quebrada())
    assert banco.fila.obter_tarefa(tarefa_id).erro == "excecao:runtimeerror"


def test_json_invalido_duas_vezes_vai_para_revisao_e_conclui(banco):
    ids = _transacoes(banco, 4)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    ia = ClassificadorFalso(modo="json_invalido")

    _processar(banco, ia)
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.PENDENTE
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.NA_FILA}
    _processar(banco, ia)

    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert ia.chamadas == 2
    assert tarefa.status is StatusTarefa.CONCLUIDA
    assert tarefa.erro == "json_invalido"
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.PENDENTE_REVISAO}


def test_json_invalido_uma_vez_depois_acerta(banco):
    ids = _transacoes(banco, 2)
    banco.fila.enfileirar_lote(ids)
    ia = ClassificadorFalso(modo="json_invalido")
    _processar(banco, ia)
    ia.modo = "acerta"
    _processar(banco, ia)
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


def test_worker_morto_no_meio_e_retomado_conclui(banco, relogio):
    ids = _transacoes(banco, 3)
    tarefa_id = banco.fila.enfileirar_lote(ids)
    assert banco.fila.reivindicar().id == tarefa_id  # worker "morre" sem concluir
    ia = ClassificadorFalso()
    assert _processar(banco, ia) is False  # ainda em processando

    relogio.avancar(minutes=11)
    assert banco.fila.recuperar_presas(relogio()) == 1
    assert _processar(banco, ia) is True
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.CONCLUIDA and tarefa.tentativas == 2
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


def test_tarefa_obsoleta_nao_altera_nada(banco, relogio):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    class Lenta(ClassificadorFalso):
        """Durante a chamada, a tarefa e dada como presa e reivindicada por outro worker."""

        def classificar(self, itens, categorias_por_sinal):
            respostas = super().classificar(itens, categorias_por_sinal)
            relogio.avancar(minutes=11)
            banco.fila.recuperar_presas(relogio())
            return respostas

    assert _processar(banco, Lenta()) is True
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.NA_FILA}
    assert {r.origem for r in banco.transacoes.por_ids(ids)} == {None}


def test_reprocessar_ignora_ids_ja_na_fila_e_respeita_flag(banco):
    ids = _transacoes(banco, 25)
    na_fila = banco.fila.enfileirar_lote(ids[:3])
    # 2 em revisao, 1 classificada pela regra
    for i in ids[3:5]:
        banco.transacoes.atualizar_categoria_condicional(i, None, None, Estado.PENDENTE_REVISAO)
    banco.transacoes.atualizar_categoria_se_nao_usuario(
        ids[5], _cat(banco, "Mercado"), Origem.REGRA, Estado.CLASSIFICADA
    )

    assert reprocessar(banco, banco.fila) == 19
    tamanhos = [len(t.itens) for t in banco.fila.listar_tarefas(StatusTarefa.PENDENTE)]
    assert tamanhos == [3, 10, 9]
    assert banco.fila.obter_tarefa(na_fila).itens == tuple(ids[:3])
    assert reprocessar(banco, banco.fila) == 0
    assert reprocessar(banco, banco.fila, incluir_revisao=True) == 2
    assert banco.fila.ids_em_tarefas_ativas() == set(ids) - {ids[5]}


def test_enfileirar_em_lotes_tamanho(banco):
    ids = _transacoes(banco, 7)
    assert enfileirar_em_lotes(banco.fila, ids + ids[:2], tamanho=3) == 7
    tamanhos = [len(t.itens) for t in banco.fila.listar_tarefas()]
    assert tamanhos == [3, 3, 1]
    assert enfileirar_em_lotes(banco.fila, ids) == 0
    with pytest.raises(ValueError):
        enfileirar_em_lotes(banco.fila, ids, tamanho=11)
    with pytest.raises(ValueError):
        enfileirar_em_lotes(banco.fila, ids, tamanho=0)


def test_logs_sem_descricoes_valores_ou_categorias(banco, relogio, caplog):
    caplog.set_level(logging.DEBUG)
    ids = _transacoes(banco, 6)
    reprocessar(banco, banco.fila)
    _processar(banco, ClassificadorFalso(respostas={ids[0]: "Alimentação"}))
    reprocessar(banco, banco.fila, incluir_revisao=True)
    _processar(banco, ClassificadorFalso(modo="json_invalido"))
    _processar(banco, ClassificadorFalso(modo="timeout"))
    relogio.avancar(seconds=31)

    class Quebrada(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            raise ValueError(itens[0].descricao)

    _processar(banco, Quebrada())

    texto = " | ".join(caplog.messages)
    assert "classificacao:" in texto
    for proibido in (
        DESCRICAO_BASE,
        "PADARIA",
        "Alimentação",
        CATEGORIA_INVENTADA,
        "Mercado",
        "-137",
        "1,37",
    ):
        assert proibido not in texto


def test_excecao_fora_da_ia_reagenda_em_30s(banco, relogio, monkeypatch):
    from assistente.aplicacao import classificar

    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    def quebra(*_a, **_k):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(classificar, "_gravar", quebra)
    assert _processar(banco, ClassificadorFalso()) is True
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE
    assert tarefa.erro == "excecao:operationalerror"
    assert tarefa.proxima_tentativa_em == relogio.agora + timedelta(seconds=30)
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.NA_FILA}
    assert {r.origem for r in banco.transacoes.por_ids(ids)} == {None}

    monkeypatch.undo()
    relogio.avancar(seconds=31)
    assert _processar(banco, ClassificadorFalso()) is True
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.CLASSIFICADA}


@pytest.mark.parametrize("modo", ["json_invalido", "offline"])
def test_tarefa_obsoleta_ao_registrar_erro_nao_altera_nada(banco, relogio, modo, caplog):
    ids = _transacoes(banco, 2)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    class FalhaLenta(ClassificadorFalso):
        """Falha depois que a tarefa ja foi devolvida por `recuperar_presas`."""

        def classificar(self, itens, categorias_por_sinal):
            relogio.avancar(minutes=11)
            banco.fila.recuperar_presas(relogio())
            return super().classificar(itens, categorias_por_sinal)

    caplog.set_level(logging.WARNING)
    assert _processar(banco, FalhaLenta(modo=modo)) is True
    tarefa = banco.fila.obter_tarefa(tarefa_id)
    assert tarefa.status is StatusTarefa.PENDENTE
    assert tarefa.erro == "presa" and tarefa.falhas_json_invalido == 0
    assert {r.estado for r in banco.transacoes.por_ids(ids)} == {Estado.NA_FILA}
    assert "obsoleta" in caplog.text


def test_falha_ao_registrar_erro_nao_propaga(banco, monkeypatch, caplog):
    ids = _transacoes(banco, 1)
    tarefa_id = banco.fila.enfileirar_lote(ids)

    def quebra(*_a, **_k):
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(banco.fila, "registrar_falha", quebra)
    caplog.set_level(logging.ERROR)
    assert _processar(banco, ClassificadorFalso(modo="timeout")) is True
    assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.PROCESSANDO
    assert "codigo=excecao:operationalerror original=timeout" in caplog.text


def test_categoria_desativada_ou_excluida_durante_chamada_ia_vai_para_revisao(banco):
    ids = _transacoes(banco, 3)
    lazer = banco.categorias.criar(
        "Hobby Temporario", banco.categorias.obter_por_nome("Lazer").tipo
    )
    banco.fila.enfileirar_lote(ids)

    class MudaCategoriasNoMeio(ClassificadorFalso):
        def classificar(self, itens, categorias_por_sinal):
            respostas = super().classificar(itens, categorias_por_sinal)
            banco.categorias.desativar(_cat(banco, "Mercado"))
            banco.categorias.excluir(lazer.id)
            return respostas

    ia = MudaCategoriasNoMeio(
        respostas={
            ids[0]: "Mercado",
            ids[1]: "Hobby Temporario",
            ids[2]: "Saúde",
        }
    )
    assert _processar(banco, ia) is True
    r0, r1, r2 = banco.transacoes.por_ids(ids)
    assert r0.estado is Estado.PENDENTE_REVISAO and r0.categoria_id is None
    assert r1.estado is Estado.PENDENTE_REVISAO and r1.categoria_id is None
    assert r2.estado is Estado.CLASSIFICADA and r2.categoria_id == _cat(banco, "Saúde")
