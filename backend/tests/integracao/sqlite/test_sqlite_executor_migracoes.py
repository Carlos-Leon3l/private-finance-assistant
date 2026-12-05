"""Executor de migracoes: copia de seguranca e FKs desligadas (Fase 3a, RF-02).

Migracoes sinteticas (monkeypatch em `migracoes_disponiveis`); bancos so em `tmp_path`.
"""

import sqlite3
from contextlib import closing

import pytest

import assistente.adaptadores.sqlite.conexao as cx

V1 = """
CREATE TABLE pai (id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE filho (id INTEGER PRIMARY KEY,
                    pai_id INTEGER NOT NULL REFERENCES pai (id) ON DELETE CASCADE) STRICT;
INSERT INTO pai VALUES (1, 'a'), (2, 'b');
INSERT INTO filho VALUES (10, 1), (20, 2);
"""

# Reconstrucao (tira o UNIQUE de `pai.nome`): com FKs ligadas o DROP apagaria os filhos.
V2_RECONSTROI = """-- requer: fk_desligadas
CREATE TABLE pai_nova (id INTEGER PRIMARY KEY, nome TEXT NOT NULL) STRICT;
INSERT INTO pai_nova SELECT id, nome FROM pai;
DROP TABLE pai;
ALTER TABLE pai_nova RENAME TO pai;
"""

V2_ORFA = """-- requer: fk_desligadas
DELETE FROM pai WHERE id = 1;
"""

V2_COPIA = """-- requer: copia_de_seguranca
CREATE TABLE extra (x INTEGER) STRICT;
"""


def _usar(monkeypatch, *sqls: str) -> None:
    migracoes = [(i, sql) for i, sql in enumerate(sqls, start=1)]
    monkeypatch.setattr(cx, "migracoes_disponiveis", lambda: migracoes)


def _versoes(conn) -> list[int]:
    return [r[0] for r in conn.execute("SELECT versao FROM schema_versao ORDER BY versao")]


def _fk(conn) -> int:
    return conn.execute("PRAGMA foreign_keys").fetchone()[0]


def test_le_os_cabecalhos_requer():
    assert cx.requisitos("-- requer: copia_de_seguranca\n-- requer: fk_desligadas\nSELECT 1;") == {
        "copia_de_seguranca",
        "fk_desligadas",
    }
    assert cx.requisitos("--requer: fk_desligadas, copia_de_seguranca\n") == {
        "copia_de_seguranca",
        "fk_desligadas",
    }
    assert cx.requisitos("CREATE TABLE t (x INTEGER);") == frozenset()


def test_requisito_desconhecido_e_recusado_sem_aplicar(tmp_path, monkeypatch):
    _usar(monkeypatch, "-- requer: magica\nCREATE TABLE t (x INTEGER);")
    conn = cx.conectar(tmp_path / "t.db")
    with pytest.raises(cx.ErroMigracao):
        cx.aplicar_migracoes(conn)
    assert _versoes(conn) == []
    conn.close()


def test_fk_desligadas_permite_reconstruir_sem_cascata(tmp_path, monkeypatch):
    _usar(monkeypatch, V1, V2_RECONSTROI)
    conn = cx.conectar(tmp_path / "t.db")
    assert cx.aplicar_migracoes(conn) == [1, 2]
    assert conn.execute("SELECT count(*) FROM filho").fetchone()[0] == 2  # nada em cascata
    assert _fk(conn) == 1
    conn.execute("INSERT INTO pai VALUES (3, 'a')")  # UNIQUE removido
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO filho VALUES (30, 999)")  # FK continua valendo
    conn.close()


def test_fk_orfa_desfaz_a_migracao_e_religa_fks(tmp_path, monkeypatch):
    _usar(monkeypatch, V1, V2_ORFA)
    conn = cx.conectar(tmp_path / "t.db")
    with pytest.raises(cx.ErroMigracao):
        cx.aplicar_migracoes(conn)
    assert _versoes(conn) == [1]  # a versao 2 nao foi registrada
    assert not conn.in_transaction
    assert conn.execute("SELECT count(*) FROM pai").fetchone()[0] == 2  # ROLLBACK
    assert _fk(conn) == 1
    conn.close()


def test_erro_no_meio_religa_fks(tmp_path, monkeypatch):
    _usar(monkeypatch, V1, "-- requer: fk_desligadas\nDROP TABLE pai;\nSELECT * FROM nao_existe;")
    conn = cx.conectar(tmp_path / "t.db")
    with pytest.raises(sqlite3.OperationalError):
        cx.aplicar_migracoes(conn)
    assert _versoes(conn) == [1]
    assert conn.execute("SELECT count(*) FROM pai").fetchone()[0] == 2
    assert _fk(conn) == 1
    conn.close()


def test_copia_de_seguranca_so_quando_pendente(tmp_path, monkeypatch):
    caminho = tmp_path / "t.db"
    _usar(monkeypatch, V1)
    conn = cx.conectar(caminho)
    cx.aplicar_migracoes(conn)
    conn.execute("INSERT INTO pai VALUES (5, 'depois da v1')")  # vai para o WAL

    _usar(monkeypatch, V1, V2_COPIA)
    assert cx.aplicar_migracoes(conn) == [2]
    copia = cx.caminho_copia(caminho, 2)
    assert copia == tmp_path / "t.db.antes-0002.bak"
    with closing(sqlite3.connect(copia)) as antiga:
        assert antiga.execute("SELECT max(versao) FROM schema_versao").fetchone()[0] == 1
        assert antiga.execute("SELECT count(*) FROM pai").fetchone()[0] == 3  # inclui o WAL
        nomes = {r[0] for r in antiga.execute("SELECT name FROM sqlite_master")}
        assert "extra" not in nomes
    assert not (tmp_path / "t.db.antes-0002.bak.tmp").exists()

    copia.unlink()
    assert cx.aplicar_migracoes(conn) == []  # ja migrado: nenhuma copia nova
    assert not copia.exists()
    conn.close()


def test_falha_na_copia_nao_aplica_nada(tmp_path, monkeypatch):
    caminho = tmp_path / "t.db"
    _usar(monkeypatch, V1)
    conn = cx.conectar(caminho)
    cx.aplicar_migracoes(conn)
    cx.caminho_copia(caminho, 2).mkdir()  # destino ocupado por uma pasta: a copia falha

    _usar(monkeypatch, V1, V2_COPIA)
    with pytest.raises(cx.ErroMigracao):
        cx.aplicar_migracoes(conn)
    assert _versoes(conn) == [1]
    nomes = {r[0] for r in conn.execute("SELECT name FROM sqlite_master")}
    assert "extra" not in nomes
    conn.close()


def test_banco_em_memoria_e_banco_novo_nao_geram_copia(tmp_path, monkeypatch):
    _usar(monkeypatch, V1, V2_COPIA)
    memoria = cx.conectar(cx.MEMORIA)
    assert cx.aplicar_migracoes(memoria) == [1, 2]
    assert cx.arquivo_do_banco(memoria) is None
    memoria.close()

    conn = cx.conectar(tmp_path / "novo.db")
    assert cx.aplicar_migracoes(conn) == [1, 2]  # nada anterior a proteger
    assert list(tmp_path.glob("*.bak")) == []
    conn.close()


def test_ate_limita_as_versoes_e_recusa_banco_mais_novo(tmp_path, monkeypatch):
    _usar(monkeypatch, V1, V2_COPIA)
    conn = cx.conectar(tmp_path / "t.db")
    assert cx.aplicar_migracoes(conn, ate=1) == [1]
    assert cx.aplicar_migracoes(conn) == [2]
    with pytest.raises(RuntimeError):
        cx.aplicar_migracoes(conn, ate=1)  # codigo "antigo" nao abre banco mais novo
    conn.close()
