"""Escopo por usuario nos repositorios SQLite (Fase 3a, RF-09 parte banco).

Dois usuarios no mesmo banco: B nunca ve nem altera registros de A; ids de A no
repositorio de B se comportam como inexistentes. So extratos ficticios de `exemplos/`.
"""

from datetime import date
from pathlib import Path

import pytest

from assistente.adaptadores.leitores import carregar_perfil, leitores_extrato
from assistente.adaptadores.sqlite import AcessoSqlite, BancoSqlite, abrir_banco
from assistente.aplicacao.analise import analisar
from assistente.aplicacao.classificar import reprocessar
from assistente.aplicacao.importar_extrato import importar_extrato
from assistente.aplicacao.meses import listar_meses
from assistente.aplicacao.resumo import resumo_do_mes
from assistente.dominio.categoria import TipoCategoria
from assistente.dominio.transacao import Estado, Origem, Sinal
from assistente.portas.repositorio import (
    FiltroTransacoes,
    NaoEncontrado,
    NovaTransacao,
)

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()
CSV = (EXEMPLOS / "extrato_exemplo.csv").read_bytes()
SEGREDO = "segredo-de-teste"
HASH = "$argon2id$v=19$m=65536,t=3,p=1$ficticio$ficticio"


def _importar_ofx(banco: BancoSqlite):
    return importar_extrato(banco, banco.fila, OFX, "extrato.ofx", leitores_extrato(), None)


def _importar_csv(banco: BancoSqlite):
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    return importar_extrato(
        banco, banco.fila, CSV, "csv", leitores_extrato(perfil), "Carteira Ficticia"
    )


def _criar_usuario(banco: BancoSqlite, login: str) -> BancoSqlite:
    with banco.transacao():
        novo = AcessoSqlite(sessao=banco.sessao).usuarios.criar(login, None, "membro", HASH)
        outro = banco.com_usuario(novo.id)
        outro.categorias.semear_padrao()
    return outro


@pytest.fixture
def a_e_b(tmp_path):
    """A = usuario 1 (dono atual) com extratos e personalizacoes; B = usuario novo."""
    with abrir_banco(tmp_path / "e.db", segredo=SEGREDO, usuario_id=1) as a:
        b = _criar_usuario(a, "bia")
        _importar_ofx(a)
        _importar_csv(a)
        cat = a.categorias.criar("Exclusiva de A", TipoCategoria.SAIDA)
        a.regras.criar("PADARIA", Sinal.DEBITO, cat.id)
        a.orcamentos.definir(cat.id, 12345)
        yield a, b


def _ids(banco: BancoSqlite) -> dict[str, set[int]]:
    transacoes, _ = banco.transacoes.listar(FiltroTransacoes(por_pagina=200))
    return {
        "contas": {c.id for c in banco.contas.listar_contas()},
        "importacoes": {i.id for i in banco.importacoes.listar_importacoes()},
        "transacoes": {t.id for t in transacoes},
        "categorias": {c.id for c in banco.categorias.listar(incluir_inativas=True)},
        "regras": {r.id for r in banco.regras.listar()},
        "orcamentos": {o.categoria_id for o in banco.orcamentos.listar()},
        "tarefas": {t.id for t in banco.fila.listar_tarefas() if t.usuario_id is not None},
    }


def test_b_nao_enxerga_nada_de_a(a_e_b):
    a, b = a_e_b
    ids_a, ids_b = _ids(a), _ids(b)
    assert all(ids_a.values())  # A tem de tudo
    assert ids_b["contas"] == ids_b["importacoes"] == ids_b["transacoes"] == set()
    assert ids_b["regras"] == ids_b["orcamentos"] == ids_b["tarefas"] == set()
    assert len(ids_b["categorias"]) == 17
    for nome, ids in ids_a.items():
        assert ids.isdisjoint(ids_b[nome]), nome
    assert b.transacoes.agregados_por_mes() == []
    assert b.transacoes.agregados_no_intervalo(date(2000, 1, 1), date(2100, 1, 1)) == []
    assert b.transacoes.ids_por_estado(list(Estado)) == []
    assert b.categorias.obter_por_nome("Exclusiva de A") is None
    assert b.fila.ids_em_tarefas_ativas() == set()


def test_ids_de_a_no_repositorio_de_b_sao_inexistentes(a_e_b):
    a, b = a_e_b
    conta = a.contas.listar_contas()[0]
    importacao = a.importacoes.listar_importacoes()[0]
    transacao = a.transacoes.listar(FiltroTransacoes())[0][0]
    categoria = a.categorias.obter_por_nome("Exclusiva de A")
    regra = a.regras.listar()[0]
    tarefa = a.fila.listar_tarefas()[0]

    assert b.contas.obter_conta(conta.id) is None
    assert b.importacoes.obter_importacao(importacao.id) is None
    assert b.importacoes.buscar_importacao_por_hash(importacao.hash_arquivo) is None
    assert b.transacoes.obter(transacao.id) is None
    assert b.transacoes.por_ids([transacao.id]) == []
    assert b.categorias.obter(categoria.id) is None
    assert b.regras.obter(regra.id) is None
    assert b.fila.obter_tarefa(tarefa.id) is None
    assert b.saldos.ultimo_saldo_ate(conta.id, date(2100, 1, 1)) is None

    with pytest.raises(NaoEncontrado):
        b.importacoes.excluir_importacao(importacao.id)
    with pytest.raises(NaoEncontrado):
        b.importacoes.atualizar_contadores(importacao.id, importacao.contadores)
    with pytest.raises(NaoEncontrado):
        b.importacoes.vincular(importacao.id, transacao.id)
    with pytest.raises(NaoEncontrado):
        b.categorias.renomear(categoria.id, "Roubada")
    with pytest.raises(NaoEncontrado):
        b.categorias.desativar(categoria.id)
    with pytest.raises(NaoEncontrado):
        b.categorias.excluir(categoria.id)
    with pytest.raises(NaoEncontrado):
        b.regras.criar("X", Sinal.DEBITO, categoria.id)
    with pytest.raises(NaoEncontrado):
        b.regras.definir_ativa(regra.id, False)
    with pytest.raises(NaoEncontrado):
        b.regras.excluir(regra.id)
    with pytest.raises(NaoEncontrado):
        b.orcamentos.definir(categoria.id, 100)
    with pytest.raises(NaoEncontrado):
        b.orcamentos.remover(categoria.id)
    with pytest.raises(NaoEncontrado):
        b.saldos.inserir_saldo(conta.id, importacao.id, date(2026, 1, 1), 1)
    with pytest.raises(NaoEncontrado):
        b.importacoes.criar_importacao(conta.id, "csv", "f" * 64)
    assert not b.transacoes.atualizar_categoria(
        transacao.id, b.categorias.listar()[0].id, Origem.USUARIO, Estado.CLASSIFICADA
    )
    assert b.fila.enfileirar_lote([transacao.id]) is None
    assert b.categorias.contar_em_uso(categoria.id) == 0

    # Nada de A mudou.
    assert a.categorias.obter(categoria.id).nome == "Exclusiva de A"
    assert a.regras.obter(regra.id).ativa
    assert a.importacoes.obter_importacao(importacao.id) is not None
    assert a.transacoes.obter(transacao.id) == transacao


def test_categoria_de_a_nao_entra_nas_transacoes_de_b(a_e_b):
    a, b = a_e_b
    _importar_ofx(b)
    alvo = b.transacoes.listar(FiltroTransacoes())[0][0]
    categoria_a = a.categorias.obter_por_nome("Exclusiva de A")
    with pytest.raises(NaoEncontrado):
        b.transacoes.atualizar_categoria(
            alvo.id, categoria_a.id, Origem.USUARIO, Estado.CLASSIFICADA
        )
    with pytest.raises(NaoEncontrado):
        b.transacoes.atualizar_categoria_condicional(
            alvo.id, None, None, Estado.PENDENTE_REVISAO, 0.3, sugestao_categoria_id=categoria_a.id
        )
    assert b.transacoes.obter(alvo.id) == alvo


def test_b_importa_exatamente_o_mesmo_arquivo_que_a(a_e_b):
    a, b = a_e_b
    resumo_b = _importar_ofx(b)
    resumo_a = _importar_ofx(a)  # para A continua ja importado
    assert not resumo_b.ja_importado and resumo_a.ja_importado
    assert resumo_b.novas == resumo_b.total > 0
    assert resumo_b.conta_id != resumo_a.conta_id  # mesma chave HMAC, contas separadas
    assert _importar_ofx(b).ja_importado
    assert b.transacoes.resumo_diario_consistente()


def test_seed_por_usuario_e_nomes_repetidos(a_e_b):
    a, b = a_e_b
    assert b.categorias.semear_padrao() == 0
    nova_b = b.categorias.criar("Exclusiva de A", TipoCategoria.SAIDA)  # mesmo nome, outro dono
    regra_b = b.regras.criar("PADARIA", Sinal.DEBITO, nova_b.id)
    assert regra_b.id != a.regras.listar()[0].id
    assert b.regras.criar_ou_atualizar("PADARIA", Sinal.DEBITO, nova_b.id).id == regra_b.id
    assert len(a.regras.listar()) == 1


def test_reprocessar_e_enfileirar_so_do_usuario(a_e_b):
    a, b = a_e_b
    _importar_ofx(b)
    tarefas_a = {t.id for t in a.fila.listar_tarefas()}
    assert reprocessar(b, b.fila, incluir_revisao=True) == 0  # importacao ja enfileirou tudo
    novas = {t.id for t in b.fila.listar_tarefas()}
    assert novas and novas.isdisjoint(tarefas_a)
    assert {t.usuario_id for t in b.fila.listar_tarefas()} == {b.usuario_id}
    # Tarefa de mercado (sem dono) aparece para os dois.
    mercado = a.fila.enfileirar_tarefa("coletar_mercado")
    assert a.fila.obter_tarefa(mercado) is not None and b.fila.obter_tarefa(mercado) is not None
    assert b.fila.obter_tarefa(mercado).usuario_id is None
    assert b.fila.contar_tarefas() == len(novas) + 1


def test_excluir_importacao_nao_apaga_tarefa_de_mercado(a_e_b):
    a, _ = a_e_b
    mercado = a.fila.enfileirar_tarefa("coletar_mercado")
    for importacao in a.importacoes.listar_importacoes():
        a.importacoes.excluir_importacao(importacao.id)
    assert a.fila.obter_tarefa(mercado) is not None
    assert [t.id for t in a.fila.listar_tarefas()] == [mercado]


def test_totais_de_b_iguais_aos_de_um_banco_so_com_b(tmp_path):
    """B no banco compartilhado (com A cheio de dados) == B sozinho num banco proprio."""
    with abrir_banco(tmp_path / "so_b.db", segredo=SEGREDO, usuario_id=1) as so_b:
        _importar_ofx(so_b)
        esperado = _fotografia(so_b)

    with abrir_banco(tmp_path / "junto.db", segredo=SEGREDO, usuario_id=1) as b:
        _importar_ofx(b)  # B e o usuario 1 aqui: mesmos ids que no banco sozinho
        a = _criar_usuario(b, "ana")
        _importar_ofx(a)
        _importar_csv(a)
        for t in a.transacoes.listar(FiltroTransacoes(por_pagina=200))[0]:
            a.transacoes.atualizar_categoria(
                t.id, a.categorias.listar()[0].id, Origem.USUARIO, Estado.CLASSIFICADA
            )
        assert _fotografia(b) == esperado
        assert _fotografia(a) != esperado


def _fotografia(banco: BancoSqlite) -> dict:
    meses = listar_meses(banco)
    return {
        "meses": meses,
        "resumos": [resumo_do_mes(banco, m.mes) for m in meses],
        "analise": analisar(banco, date(2026, 1, 1), date(2026, 12, 31)),
        "agregados": banco.transacoes.agregados_por_mes(),
    }


def test_inserir_transacao_com_conta_de_outro_usuario_falha(a_e_b):
    a, b = a_e_b
    conta_a = a.contas.listar_contas()[0]
    imp_a = a.importacoes.listar_importacoes()[0]
    with pytest.raises(NaoEncontrado):
        b.transacoes.inserir_se_nova(
            NovaTransacao(
                conta_id=conta_a.id,
                importacao_id=imp_a.id,
                formato="csv",
                data=date(2026, 1, 1),
                descricao="X",
                descricao_hash="x",
                descricao_regra="X",
                valor_centavos=-1,
                hash_unico="b-intrusa",
            )
        )


def test_usuario_id_invalido_e_recusado(tmp_path):
    with abrir_banco(tmp_path / "v.db", segredo=SEGREDO, usuario_id=1) as banco:
        for invalido in (0, -1, True, "1", None):
            with pytest.raises(ValueError):
                banco.com_usuario(invalido)
