"""Migracoes, pragmas, unidade de trabalho e segredo local (SQLite). Somente dados falsos."""

import re
import sqlite3

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.adaptadores.sqlite.conexao import (
    _comandos,
    aplicar_migracoes,
    caminho_segredo,
    carregar_segredo,
    conectar,
    migracoes_disponiveis,
)
from assistente.config import Config

TABELAS = {
    "schema_versao",
    "seed_aplicado",
    "contas",
    "importacoes",
    "importacao_transacoes",
    "saldos_informados",
    "categorias",
    "transacoes",
    "regras",
    "tarefas",
    "tarefa_itens",
    "ativos_acompanhados",
    "fontes_noticias",
    "cotacoes",
    "noticias",
    "coletas",
    "briefings",
}


def _colunas(conn: sqlite3.Connection, tabela: str) -> set[str]:
    return {r["name"] for r in conn.execute(f"PRAGMA table_info({tabela})")}


def test_migracoes_empacotadas_numeradas():
    versoes = [v for v, _ in migracoes_disponiveis()]
    assert versoes[0] == 1
    assert versoes == sorted(set(versoes))


def test_migracoes_idempotentes(tmp_path):
    caminho = tmp_path / "t.db"
    conn = conectar(caminho)
    assert aplicar_migracoes(conn) == [v for v, _ in migracoes_disponiveis()]
    assert aplicar_migracoes(conn) == []
    conn.close()

    conn = conectar(caminho)
    assert aplicar_migracoes(conn) == []
    total = len(migracoes_disponiveis())
    assert conn.execute("SELECT count(*) FROM schema_versao").fetchone()[0] == total
    conn.close()


def test_abrir_duas_vezes_nao_reaplica(tmp_path):
    caminho = tmp_path / "t.db"
    abrir_banco(caminho, usuario_id=1).fechar()
    with abrir_banco(caminho, usuario_id=1) as banco:
        versoes = [r[0] for r in banco.conexao.execute("SELECT versao FROM schema_versao")]
        assert versoes == [v for v, _ in migracoes_disponiveis()]


def test_wal_foreign_keys_e_busy_timeout(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        conn = banco.conexao
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] >= 1000
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO importacoes (conta_id, formato, hash_arquivo, criada_em)"
                " VALUES (999, 'ofx', 'h', 'x')"
            )


def test_schema_conforme_spec(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        conn = banco.conexao
        tabelas = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert TABELAS <= tabelas
        assert {
            "chave",
            "banco",
            "numero_mascarado",
            "apelido",
            "criada_em",
        } <= _colunas(conn, "contas")
        assert {
            "hash_arquivo",
            "total",
            "novas",
            "duplicadas",
            "possiveis_duplicatas",
            "classificadas_por_regra",
            "enfileiradas",
        } <= _colunas(conn, "importacoes")
        assert {
            "descricao_hash",
            "descricao_regra",
            "valor_centavos",
            "fitid",
            "hash_unico",
            "origem_categoria",
            "estado",
            "confianca",
            "sugestao_categoria_id",
            "possivel_duplicata",
        } <= _colunas(conn, "transacoes")
        assert {
            "tentativas",
            "max_tentativas",
            "proxima_tentativa_em",
            "reivindicada_em",
            "falhas_json_invalido",
            "erro",
        } <= _colunas(conn, "tarefas")
        indices = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='index'")}
        assert {
            "idx_transacoes_data",
            "idx_transacoes_categoria",
            "idx_transacoes_conta_data_valor",
            "idx_transacoes_estado",
            "idx_tarefas_status_proxima",
            "idx_tarefa_itens_transacao",
            "idx_transacoes_possivel_duplicata",
        } <= indices
        # Nenhuma coluna para nome de arquivo nem numero completo de conta.
        assert not any(
            "arquivo" in c and c != "hash_arquivo" for c in _colunas(conn, "importacoes")
        )
        assert "numero_completo" not in _colunas(conn, "contas")


def test_migracao_com_erro_e_desfeita(tmp_path, monkeypatch):
    import assistente.adaptadores.sqlite.conexao as conexao

    monkeypatch.setattr(
        conexao,
        "migracoes_disponiveis",
        lambda: [(1, "CREATE TABLE a (x INTEGER);\nCREATE TABLE a (x INTEGER);\n")],
    )
    conn = conectar(tmp_path / "t.db")
    with pytest.raises(sqlite3.OperationalError):
        conexao.aplicar_migracoes(conn)
    assert not conn.in_transaction
    tabelas = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert "a" not in tabelas
    assert conn.execute("SELECT count(*) FROM schema_versao").fetchone()[0] == 0


def test_banco_mais_novo_que_codigo_e_recusado(tmp_path):
    caminho = tmp_path / "t.db"
    abrir_banco(caminho, usuario_id=1).fechar()
    conn = conectar(caminho)
    conn.execute("INSERT INTO schema_versao (versao, aplicada_em) VALUES (9999, 'x')")
    with pytest.raises(RuntimeError):
        aplicar_migracoes(conn)
    conn.close()


def test_divisao_de_comandos_respeita_gatilhos():
    sql = (
        "-- comentario\nCREATE TABLE t (x INTEGER);\n"
        "CREATE TRIGGER g AFTER INSERT ON t BEGIN\n  SELECT 1;\n  SELECT 2;\nEND;\n-- fim\n"
    )
    assert len(list(_comandos(sql))) == 2
    with pytest.raises(RuntimeError):
        list(_comandos("CREATE TABLE t (x INTEGER)"))


def test_transacao_atomica_desfaz_tudo(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        antes = len(banco.categorias.listar())
        with pytest.raises(RuntimeError), banco.transacao():
            banco.categorias.criar("Pets", "saida")
            with banco.transacao():  # aninhada vira savepoint
                banco.categorias.criar("Viagem", "saida")
            raise RuntimeError("falha no meio da importacao")
        assert len(banco.categorias.listar()) == antes
        assert not banco.conexao.in_transaction


def test_savepoint_interno_desfaz_so_o_bloco(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        antes = len(banco.categorias.listar())
        with banco.transacao():
            banco.categorias.criar("Pets", "saida")
            with pytest.raises(RuntimeError), banco.transacao():
                banco.categorias.criar("Viagem", "saida")
                raise RuntimeError("x")
        nomes = {c.nome for c in banco.categorias.listar()}
        assert len(nomes) == antes + 1
        assert "Pets" in nomes and "Viagem" not in nomes


def test_segredo_gerado_uma_vez_ao_lado_do_banco(tmp_path):
    caminho = tmp_path / "sub" / "t.db"
    primeiro = carregar_segredo(caminho)
    arquivo = caminho_segredo(caminho)
    assert arquivo.name == "t.db.segredo"
    assert arquivo.exists()
    assert carregar_segredo(caminho) == primeiro
    assert len(primeiro) >= 32


def test_segredo_da_config_nao_cria_arquivo(tmp_path):
    caminho = tmp_path / "t.db"
    assert carregar_segredo(caminho, "segredo-de-teste") == b"segredo-de-teste"
    assert not caminho_segredo(caminho).exists()


def test_abrir_banco_da_config(tmp_path):
    from assistente.adaptadores.sqlite import abrir_banco_da_config

    config = Config(
        db_path=tmp_path / "c.db",
        ia_url="http://localhost:1/v1",
        ia_modelo="m",
        perfis_dir=tmp_path,
        host="127.0.0.1",
        porta=8000,
        segredo="segredo-de-teste",
    )
    with abrir_banco_da_config(config) as banco:
        assert banco.categorias.listar()
    assert not caminho_segredo(config.db_path).exists()


def test_segredo_concorrente_e_unico(tmp_path):
    import threading

    caminho = tmp_path / "t.db"
    barreira = threading.Barrier(8)
    resultados: list[bytes] = []

    def carregar() -> None:
        barreira.wait()
        resultados.append(carregar_segredo(caminho))

    threads = [threading.Thread(target=carregar) for _ in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    assert len(resultados) == 8 and len(set(resultados)) == 1
    assert caminho_segredo(caminho).read_text(encoding="ascii").encode() == resultados[0]
    assert [p.name for p in tmp_path.iterdir()] == ["t.db.segredo"]


def test_segredo_interrompido_nao_deixa_arquivo_vazio(tmp_path, monkeypatch):
    import assistente.adaptadores.sqlite.conexao as conexao

    caminho = tmp_path / "t.db"

    def falhar(_fd: int) -> None:
        raise OSError("disco cheio simulado")

    monkeypatch.setattr(conexao.os, "fsync", falhar)
    with pytest.raises(OSError):
        carregar_segredo(caminho)
    assert list(tmp_path.iterdir()) == []
    monkeypatch.undo()
    assert carregar_segredo(caminho)


def test_segredo_vazio_e_recusado(tmp_path):
    caminho = tmp_path / "t.db"
    caminho_segredo(caminho).write_text("")
    with pytest.raises(RuntimeError):
        carregar_segredo(caminho)


def test_migra_banco_da_fase_1_para_0004(tmp_path, monkeypatch):
    import assistente.adaptadores.sqlite.conexao as conexao

    todas = conexao.migracoes_disponiveis()
    monkeypatch.setattr(conexao, "migracoes_disponiveis", lambda: [m for m in todas if m[0] <= 2])
    conn = conectar(tmp_path / "t.db")
    assert aplicar_migracoes(conn) == [1, 2]
    for nome, norm, tipo, padrao in (
        ("Investimentos", "investimentos", "neutra", 1),
        ("Mercado", "mercado", "saida", 1),
        ("Investimentos", "investimentos-meu", "neutra", 0),
    ):
        conn.execute(
            "INSERT INTO categorias (nome, nome_normalizado, tipo, padrao) VALUES (?, ?, ?, ?)",
            (nome, norm, tipo, padrao),
        )
    monkeypatch.undo()
    assert aplicar_migracoes(conn, ate=6) == [3, 4, 5, 6]
    assert aplicar_migracoes(conn, ate=6) == []
    marcadas = [
        r[0] for r in conn.execute("SELECT nome_normalizado FROM categorias WHERE investimento = 1")
    ]
    assert marcadas == ["investimentos"]
    assert {"categoria_id", "limite_centavos", "criado_em"} <= _colunas(conn, "orcamentos")
    conn.close()


def test_orcamentos_restricoes_e_cascade(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        conn = banco.conexao
        mercado = banco.categorias.obter_por_nome("Mercado").id
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO orcamentos VALUES (?, 0, 'x')", (mercado,))
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO orcamentos VALUES (999999, 100, 'x')")
        conn.execute("INSERT INTO orcamentos VALUES (?, 100, 'x')", (mercado,))
        conn.execute("DELETE FROM categorias WHERE id = ?", (mercado,))
        assert conn.execute("SELECT count(*) FROM orcamentos").fetchone()[0] == 0
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("UPDATE categorias SET investimento = 2")


_SQL_ESQUEMA = "SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL"


def test_0005_aplica_sobre_banco_0004_sem_tocar_no_existente(tmp_path, monkeypatch):
    import assistente.adaptadores.sqlite.conexao as conexao

    todas = conexao.migracoes_disponiveis()
    monkeypatch.setattr(conexao, "migracoes_disponiveis", lambda: [m for m in todas if m[0] <= 4])
    conn = conectar(tmp_path / "t.db")
    assert aplicar_migracoes(conn) == [1, 2, 3, 4]
    conn.execute(
        "INSERT INTO tarefas (tipo, proxima_tentativa_em, criada_em, atualizada_em)"
        " VALUES ('classificar', 'x', 'x', 'x'), ('classificar', 'x', 'x', 'x')"
    )
    antes = {
        r[0]: r[1]
        for r in conn.execute("SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL")
    }
    monkeypatch.undo()
    assert aplicar_migracoes(conn, ate=6) == [5, 6]
    depois = {
        r[0]: r[1]
        for r in conn.execute("SELECT name, sql FROM sqlite_master WHERE sql IS NOT NULL")
    }
    assert {k: depois[k] for k in antes} == antes  # expand-only: nada existente mudou
    assert conn.execute("SELECT count(*) FROM tarefas").fetchone()[0] == 2
    codigos = [r[0] for r in conn.execute("SELECT codigo FROM ativos_acompanhados ORDER BY ordem")]
    assert codigos == ["^BVSP", "USDBRL=X", "^GSPC"]
    assert conn.execute("SELECT count(*) FROM fontes_noticias").fetchone()[0] == 0
    for tabela in ("ativos_acompanhados", "fontes_noticias", "cotacoes", "noticias", "coletas"):
        assert "STRICT" in depois[tabela]
    assert "STRICT" in depois["briefings"]
    conn.close()


def test_0006_acentua_o_seed_do_dolar_sem_tocar_no_que_o_usuario_mudou(tmp_path, monkeypatch):
    import assistente.adaptadores.sqlite.conexao as conexao

    todas = conexao.migracoes_disponiveis()
    monkeypatch.setattr(conexao, "migracoes_disponiveis", lambda: [m for m in todas if m[0] <= 5])
    conn = conectar(tmp_path / "t.db")
    assert aplicar_migracoes(conn) == [1, 2, 3, 4, 5]
    nome = "SELECT nome FROM ativos_acompanhados WHERE codigo = ?"
    assert conn.execute(nome, ("USDBRL=X",)).fetchone()[0] == "Dolar"
    conn.execute("UPDATE ativos_acompanhados SET nome = 'Meu Dolar' WHERE codigo = '^GSPC'")
    monkeypatch.undo()
    assert aplicar_migracoes(conn, ate=6) == [6]
    assert conn.execute(nome, ("USDBRL=X",)).fetchone()[0] == "Dólar"
    assert conn.execute(nome, ("^GSPC",)).fetchone()[0] == "Meu Dolar"
    assert conn.execute(nome, ("^BVSP",)).fetchone()[0] == "Ibovespa"
    # idempotente: reaplicar o UPDATE nao muda nada; nome trocado pelo usuario fica como esta
    sql = dict(todas)[6]
    conn.execute(
        "UPDATE ativos_acompanhados SET nome = 'Dolar comercial' WHERE codigo = 'USDBRL=X'"
    )
    conn.executescript(re.sub(r"--[^\n]*", "", sql))
    assert conn.execute(nome, ("USDBRL=X",)).fetchone()[0] == "Dolar comercial"
    conn.close()


def test_0006_documenta_rollback_e_so_atualiza():
    sql = dict(migracoes_disponiveis())[6]
    assert "--   UPDATE ativos_acompanhados SET nome = 'Dolar'" in sql
    sem_comentarios = re.sub(r"--[^\n]*", "", sql)
    verbos = {c.split()[0].upper() for c in _comandos(sem_comentarios) if c.strip()}
    assert verbos == {"UPDATE"}


def test_banco_novo_ja_tem_o_dolar_acentuado(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        nomes = {a.codigo: a.nome for a in banco.mercado.listar_ativos()}
    assert nomes["USDBRL=X"] == "Dólar"


def test_0005_documenta_rollback():
    sql = dict(migracoes_disponiveis())[5]
    for tabela in (
        "ativos_acompanhados",
        "fontes_noticias",
        "cotacoes",
        "noticias",
        "coletas",
        "briefings",
    ):
        assert f"--   DROP TABLE IF EXISTS {tabela};" in sql
    assert "--   DROP INDEX IF EXISTS idx_tarefas_coletar_mercado_ativa;" in sql
    # Expand-only: nenhum ALTER/DROP/UPDATE/DELETE fora dos comentarios.
    sem_comentarios = re.sub(r"--[^\n]*", "", sql)
    verbos = {c.split()[0].upper() for c in _comandos(sem_comentarios) if c.strip()}
    assert verbos == {"CREATE", "INSERT"}


def test_0005_restricoes(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        conn = banco.conexao
        for ruim in ("^bvsp", "PETR4 ", "A" * 16, "PE/TR"):
            with pytest.raises(sqlite3.IntegrityError):
                conn.execute(
                    "INSERT INTO ativos_acompanhados (codigo, nome, tipo) VALUES (?, 'x', 'acao')",
                    (ruim,),
                )
        conn.execute(
            "INSERT INTO ativos_acompanhados (codigo, nome, tipo)"
            " VALUES ('BRK-B.SA=^', 'x', 'acao')"
        )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO fontes_noticias (nome, url) VALUES ('x', 'http://a.b/r')")
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("INSERT INTO cotacoes VALUES ('bcb:432', '2026-01-01', 1.5)")
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO briefings (gerado_em, origem, texto, fatos_json)"
                " VALUES ('x', 'ia', 't', 'nao json')"
            )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO briefings (gerado_em, origem, texto, fatos_json)"
                " VALUES ('x', 'nuvem', 't', '{}')"
            )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO coletas (fonte, ultima_tentativa_em, erro)"
                " VALUES ('rss:1', 'x', 'Erro 1')"
            )


def test_0005_indice_parcial_uma_coleta_ativa(tmp_path):
    with abrir_banco(tmp_path / "t.db", usuario_id=1) as banco:
        conn = banco.conexao
        sql = (
            "INSERT INTO tarefas (tipo, status, proxima_tentativa_em, criada_em, atualizada_em)"
            " VALUES ('coletar_mercado', ?, 'x', 'x', 'x')"
        )
        conn.execute(sql, ("pendente",))
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(sql, ("processando",))
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(sql, ("pendente",))
        conn.execute(sql, ("concluida",))
        conn.execute(sql, ("falhou",))
        conn.execute("UPDATE tarefas SET status = 'concluida' WHERE status = 'pendente'")
        conn.execute(sql, ("processando",))
        # Outros tipos nao sao afetados.
        for _ in range(2):
            conn.execute(
                "INSERT INTO tarefas (tipo, proxima_tentativa_em, criada_em, atualizada_em)"
                " VALUES ('classificar', 'x', 'x', 'x')"
            )
