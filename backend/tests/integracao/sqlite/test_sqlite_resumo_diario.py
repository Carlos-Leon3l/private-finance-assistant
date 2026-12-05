"""Migracao 0004: `resumo_diario` (backfill + gatilhos) sempre igual a `transacoes` agregada."""

import hashlib
import random
from datetime import date

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.adaptadores.sqlite import conexao as cx
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.repositorio import NovaTransacao

CONSULTA_RESUMO = "SELECT data, categoria_id, debito, soma_centavos, quantidade FROM resumo_diario"
CONSULTA_REAL = (
    "SELECT data, ifnull(categoria_id, 0), valor_centavos < 0, sum(valor_centavos), count(*)"
    " FROM transacoes GROUP BY 1, 2, 3"
)


def _confere(conn):
    resumo = sorted(tuple(r) for r in conn.execute(CONSULTA_RESUMO))
    real = sorted(tuple(r) for r in conn.execute(CONSULTA_REAL))
    assert resumo == real
    assert all(r[4] > 0 for r in resumo)  # linhas zeradas sao removidas


def _nova(imp, conta, i, dia, valor):
    return NovaTransacao(
        conta_id=conta,
        importacao_id=imp,
        formato="csv",
        data=dia,
        descricao=f"FALSA {i}",
        descricao_hash=f"h{i}",
        descricao_regra="FALSA",
        valor_centavos=valor,
        hash_unico=hashlib.sha256(f"rd|{i}".encode()).hexdigest(),
    )


@pytest.fixture
def banco(tmp_path):
    with abrir_banco(tmp_path / "rd.db", segredo="segredo-de-teste", usuario_id=1) as b:
        yield b


def test_gatilhos_mantem_resumo_em_insert_update_e_delete(banco):
    sorteio = random.Random(7)
    with banco.transacao():
        conta = banco.contas.obter_ou_criar_conta("", None, "Falsa")
        imp = banco.importacoes.criar_importacao(conta.id, "csv", "c" * 64)
        categorias = [c.id for c in banco.categorias.listar()]
        ids = []
        for i in range(120):
            dia = date(2026, sorteio.randint(1, 3), sorteio.randint(1, 5))
            tid, _ = banco.transacoes.inserir_se_nova(
                _nova(imp.id, conta.id, i, dia, sorteio.choice([0, sorteio.randint(-500, 500)]))
            )
            ids.append(tid)
    conn = banco.conexao
    _confere(conn)

    with banco.transacao():  # reclassificacao (UPDATE de categoria)
        for tid in sorteio.sample(ids, 60):
            banco.transacoes.atualizar_categoria(
                tid, sorteio.choice(categorias), Origem.USUARIO, Estado.CLASSIFICADA
            )
    _confere(conn)

    with banco.transacao():  # UPDATE de data e valor
        for tid in sorteio.sample(ids, 30):
            conn.execute(
                "UPDATE transacoes SET data = ?, valor_centavos = ? WHERE id = ?",
                (date(2026, 4, sorteio.randint(1, 3)).isoformat(), sorteio.randint(-90, 90), tid),
            )
    _confere(conn)

    with banco.transacao():  # DELETE
        for tid in sorteio.sample(ids, 70):
            conn.execute("DELETE FROM transacoes WHERE id = ?", (tid,))
    _confere(conn)

    banco.importacoes.excluir_importacao(imp.id)  # remocao em massa/cascata
    assert conn.execute("SELECT count(*) FROM resumo_diario").fetchone()[0] == 0


def test_excluir_categoria_movendo_transacoes_atualiza_resumo(banco):
    with banco.transacao():
        conta = banco.contas.obter_ou_criar_conta("", None, "Falsa")
        imp = banco.importacoes.criar_importacao(conta.id, "csv", "d" * 64)
        destino = banco.categorias.obter_por_nome("Mercado")
        origem = banco.categorias.criar("Origem Falsa", destino.tipo)
        nova = _nova(imp.id, conta.id, 1, date(2026, 5, 1), -900)
        tid, _ = banco.transacoes.inserir_se_nova(nova)
        banco.transacoes.atualizar_categoria(tid, origem.id, Origem.USUARIO, Estado.CLASSIFICADA)
    banco.categorias.excluir(origem.id, mover_para=destino.id)
    _confere(banco.conexao)
    assert (
        banco.conexao.execute("SELECT categoria_id FROM resumo_diario").fetchone()[0] == destino.id
    )


def test_backfill_em_banco_da_fase_anterior(tmp_path, monkeypatch):
    todas = cx.migracoes_disponiveis()
    monkeypatch.setattr(cx, "migracoes_disponiveis", lambda: [m for m in todas if m[0] <= 3])
    conn = cx.conectar(tmp_path / "t.db")
    assert cx.aplicar_migracoes(conn) == [1, 2, 3]
    conn.execute("INSERT INTO contas (banco, apelido, criada_em, chave) VALUES ('', 'x', 'x', 'k')")
    conn.execute(
        "INSERT INTO importacoes (conta_id, formato, hash_arquivo, criada_em)"
        " VALUES (1, 'csv', 'h', 'x')"
    )
    lancamentos = [("2026-05-01", -100), ("2026-05-01", -50), ("2026-05-02", 70)]
    for i, (dia, valor) in enumerate(lancamentos):
        conn.execute(
            "INSERT INTO transacoes (conta_id, importacao_id, formato, data, descricao,"
            " descricao_hash, descricao_regra, valor_centavos, hash_unico, criada_em)"
            " VALUES (1, 1, 'csv', ?, 'D', 'h', 'D', ?, ?, 'x')",
            (dia, valor, f"u{i}"),
        )
    monkeypatch.undo()
    assert cx.aplicar_migracoes(conn) == [4, 5, 6, 7]
    assert cx.aplicar_migracoes(conn) == []
    _confere(conn)
    assert sorted(tuple(r) for r in conn.execute(CONSULTA_RESUMO)) == [
        ("2026-05-01", 0, 1, -150, 2),
        ("2026-05-02", 0, 0, 70, 1),
    ]
    conn.close()


def _semear_simples(banco):
    with banco.transacao():
        conta = banco.contas.obter_ou_criar_conta("", None, "Falsa")
        imp = banco.importacoes.criar_importacao(conta.id, "csv", "e" * 64)
        for i, valor in enumerate([-100, -50, 70, 20]):
            banco.transacoes.inserir_se_nova(
                _nova(imp.id, conta.id, i, date(2026, 5, 1 + i), valor)
            )


def test_reconstruir_resumo_diario_repara_e_e_idempotente(banco):
    _semear_simples(banco)
    conn = banco.conexao
    assert banco.transacoes.resumo_diario_consistente()
    conn.execute("UPDATE resumo_diario SET soma_centavos = soma_centavos + 999")
    conn.execute("DELETE FROM resumo_diario WHERE debito = 0")
    assert not banco.transacoes.resumo_diario_consistente()
    banco.transacoes.reconstruir_resumo_diario()
    _confere(conn)
    assert banco.transacoes.resumo_diario_consistente()
    antes = sorted(tuple(r) for r in conn.execute(CONSULTA_RESUMO))
    banco.transacoes.reconstruir_resumo_diario()
    assert sorted(tuple(r) for r in conn.execute(CONSULTA_RESUMO)) == antes


def test_startup_reconstroi_resumo_inconsistente_com_aviso_generico(tmp_path, caplog):
    caminho = tmp_path / "s.db"
    with abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1) as banco:
        _semear_simples(banco)
        banco.conexao.execute("UPDATE resumo_diario SET quantidade = quantidade + 5")
    with caplog.at_level("WARNING"):
        with abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1) as banco:
            _confere(banco.conexao)
            assert banco.transacoes.resumo_diario_consistente()
    avisos = [r.getMessage() for r in caplog.records if r.levelname == "WARNING"]
    assert len(avisos) == 1 and "FALSA" not in avisos[0]
    assert not any(c.isdigit() for c in avisos[0])


def test_startup_consistente_nao_loga(tmp_path, caplog):
    caminho = tmp_path / "s.db"
    with abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1) as banco:
        _semear_simples(banco)
    with caplog.at_level("WARNING"):
        abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1).fechar()
    assert not caplog.records
