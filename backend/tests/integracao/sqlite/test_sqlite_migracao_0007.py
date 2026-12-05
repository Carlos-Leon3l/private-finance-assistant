"""Migracao 0007 (Fase 3a, RF-01, RF-02, RNF-03) sobre um banco da Fase 2 gerado por codigo.

So dados ficticios (`banco_fase2.criar_banco_fase2`) e bancos em `tmp_path`.
"""

import os
import shutil
import sqlite3
from contextlib import closing

import pytest
from banco_fase2 import TABELAS_COM_DONO, TABELAS_FASE2, contagens, criar_banco_fase2

import assistente.adaptadores.sqlite.conexao as cx
from assistente.adaptadores.sqlite import BancoSqlite, abrir_banco
from assistente.dominio.categoria import CATEGORIAS_PADRAO

AGORA = "2026-12-01T00:00:00.000000Z"


@pytest.fixture
def fase2(tmp_path):
    caminho = tmp_path / "fase2.db"
    resumo = criar_banco_fase2(caminho)
    return caminho, resumo


def _instantaneo(conn) -> dict[str, list[tuple]]:
    """Conteudo de cada tabela da Fase 2 (colunas da versao 6, ordem estavel)."""
    fotos = {}
    for tabela in TABELAS_FASE2:
        colunas = [
            r[1] for r in conn.execute(f"PRAGMA table_info({tabela})") if r[1] != "usuario_id"
        ]
        fotos[tabela] = [
            tuple(r)
            for r in conn.execute(f"SELECT {', '.join(colunas)} FROM {tabela} ORDER BY 1, 2")
        ]
    return fotos


def _migrar(caminho):
    conn = cx.conectar(caminho)
    antes = _instantaneo(conn)
    assert cx.aplicar_migracoes(conn) == [7]
    return conn, antes


def _usuario(conn, uid: int, login: str, papel: str = "membro", estado: str = "ativo") -> None:
    conn.execute(
        "INSERT INTO usuarios (id, login, papel, estado, senha_hash, criado_em, atualizado_em)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)",
        (uid, login, papel, estado, None if estado == "pendente" else "$h$", AGORA, AGORA),
    )


# --------------------------------------------------------------- banco da Fase 2


def test_0007_declara_copia_e_fks_desligadas():
    sql = dict(cx.migracoes_disponiveis())[7]
    assert cx.requisitos(sql) == {cx.REQUER_COPIA, cx.REQUER_FK_DESLIGADAS}
    assert "Rollback" in sql and ".antes-0007.bak" in sql


def test_fase2_preserva_tudo_e_passa_para_o_usuario_1(fase2):
    caminho, resumo = fase2
    conn, antes = _migrar(caminho)
    with conn:
        assert contagens(conn) == {t: len(linhas) for t, linhas in antes.items()}
        depois = _instantaneo(conn)
        # O marcador do seed passa a ser por usuario; o resto fica igual linha a linha.
        (marcador_antigo,) = antes.pop("seed_aplicado")
        assert depois.pop("seed_aplicado") == [("categorias_padrao_v1:1", marcador_antigo[1])]
        assert depois == antes
        assert resumo["transacoes"] > 50 and all(antes.values()) and marcador_antigo
        for tabela in (*TABELAS_COM_DONO, "resumo_diario"):
            donos = conn.execute(f"SELECT DISTINCT usuario_id FROM {tabela}").fetchall()
            assert [r[0] for r in donos] == [1], tabela
        tarefas = dict(conn.execute("SELECT tipo, usuario_id FROM tarefas").fetchall())
        assert tarefas == {"classificar": 1, "coletar_mercado": None}
        donos_ativos = conn.execute("SELECT DISTINCT usuario_id FROM ativos_acompanhados")
        assert [r[0] for r in donos_ativos] == [None]  # tudo vira lista da casa
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert conn.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        usuarios = conn.execute("SELECT id, login, papel, estado, senha_hash FROM usuarios")
        assert [tuple(r) for r in usuarios] == [(1, "admin", "admin", "pendente", None)]
        marcadores = [r[0] for r in conn.execute("SELECT nome FROM seed_aplicado")]
        assert marcadores == ["categorias_padrao_v1:1"]


def test_resumo_diario_identico_a_reconstrucao(fase2):
    caminho, _ = fase2
    conn, antes = _migrar(caminho)
    banco = BancoSqlite(conn, b"segredo-de-teste", 1)
    consulta = (
        "SELECT usuario_id, data, categoria_id, debito, soma_centavos, quantidade"
        " FROM resumo_diario ORDER BY 1, 2, 3, 4"
    )
    migrado = conn.execute(consulta).fetchall()
    assert banco.transacoes.resumo_diario_consistente()
    banco.transacoes.reconstruir_resumo_diario()
    assert conn.execute(consulta).fetchall() == migrado
    assert [tuple(r[1:]) for r in migrado] == antes["resumo_diario"]
    banco.fechar()


def test_gatilhos_do_resumo_seguem_o_usuario(fase2):
    caminho, _ = fase2
    conn, _ = _migrar(caminho)
    banco = BancoSqlite(conn, b"segredo-de-teste", 1)
    t = banco.transacoes.por_ids([1])[0]
    categoria = banco.categorias.obter_por_nome("Lazer")
    banco.transacoes.atualizar_categoria(t.id, categoria.id, "usuario", "classificada")
    with banco.transacao():
        conn.execute("DELETE FROM importacao_transacoes WHERE transacao_id = 2")
        conn.execute("DELETE FROM tarefa_itens WHERE transacao_id = 2")
        conn.execute("DELETE FROM transacoes WHERE id = 2")
    assert banco.transacoes.resumo_diario_consistente()
    linhas = conn.execute("SELECT DISTINCT usuario_id FROM resumo_diario").fetchall()
    assert [r[0] for r in linhas] == [1]
    banco.fechar()


def test_copia_antes_0007_e_unica(fase2):
    caminho, _ = fase2
    conn, antes = _migrar(caminho)
    copia = cx.caminho_copia(caminho, 7)
    assert copia.name == "fase2.db.antes-0007.bak"
    with closing(sqlite3.connect(copia)) as antiga:
        antiga.row_factory = sqlite3.Row
        assert antiga.execute("SELECT max(versao) FROM schema_versao").fetchone()[0] == 6
        assert _instantaneo(antiga) == antes
    instante = copia.stat().st_mtime_ns
    assert cx.aplicar_migracoes(conn) == []
    conn.close()
    abrir_banco(caminho, segredo="segredo-de-teste", usuario_id=1).fechar()  # reabrir: ja migrado
    assert copia.stat().st_mtime_ns == instante
    assert sorted(p.name for p in caminho.parent.glob("*.bak")) == [copia.name]


def test_rollback_restaurando_a_copia(fase2):
    """RNF-03: parar tudo, restaurar o `.bak` e o codigo da Fase 2 (<= 6) volta a abrir."""
    caminho, _ = fase2
    conn, antes = _migrar(caminho)
    with pytest.raises(RuntimeError):
        cx.aplicar_migracoes(conn, ate=6)  # codigo da Fase 2 recusa o banco na versao 7
    conn.close()
    for sufixo in ("-wal", "-shm"):
        alvo = caminho.with_name(caminho.name + sufixo)
        if alvo.exists():
            os.unlink(alvo)
    shutil.copyfile(cx.caminho_copia(caminho, 7), caminho)

    restaurado = cx.conectar(caminho)
    assert cx.aplicar_migracoes(restaurado, ate=6) == []
    assert _instantaneo(restaurado) == antes
    tabelas = {r[0] for r in restaurado.execute("SELECT name FROM sqlite_master")}
    assert "usuarios" not in tabelas
    restaurado.close()


def test_falha_no_meio_da_0007_desfaz_tudo(fase2, monkeypatch):
    caminho, _ = fase2
    todas = cx.migracoes_disponiveis()
    quebrada = [
        (v, s + "\nINSERT INTO tabela_que_nao_existe VALUES (1);\n") if v == 7 else (v, s)
        for v, s in todas
    ]
    monkeypatch.setattr(cx, "migracoes_disponiveis", lambda: quebrada)
    conn = cx.conectar(caminho)
    antes = _instantaneo(conn)
    with pytest.raises(sqlite3.OperationalError):
        cx.aplicar_migracoes(conn)
    assert conn.execute("SELECT max(versao) FROM schema_versao").fetchone()[0] == 6
    assert _instantaneo(conn) == antes
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    assert cx.caminho_copia(caminho, 7).exists()
    conn.close()


# ------------------------------------------------------------------- banco novo


def test_banco_novo_tem_um_admin_pendente_dono_das_categorias_padrao(tmp_path):
    with abrir_banco(tmp_path / "novo.db", segredo="segredo-de-teste", usuario_id=1) as banco:
        conn = banco.conexao
        usuarios = conn.execute("SELECT id, papel, estado FROM usuarios").fetchall()
        assert [tuple(r) for r in usuarios] == [(1, "admin", "pendente")]
        categorias = conn.execute("SELECT usuario_id, nome FROM categorias").fetchall()
        assert len(categorias) == len(CATEGORIAS_PADRAO) == 17
        assert {r[0] for r in categorias} == {1}
        assert banco.categorias.semear_padrao() == 0
    assert list(tmp_path.glob("*.bak")) == []


# ----------------------------------------------------- unicidade e integridade


@pytest.fixture
def conn(tmp_path):
    with abrir_banco(tmp_path / "u.db", segredo="segredo-de-teste", usuario_id=1) as banco:
        _usuario(banco.conexao, 2, "bia")
        banco.com_usuario(2).categorias.semear_padrao()
        yield banco.conexao


def test_dois_usuarios_podem_repetir_chave_hash_nome_e_padrao(conn):
    for uid in (1, 2):
        conn.execute(
            "INSERT INTO contas (usuario_id, chave, banco, apelido, criada_em)"
            " VALUES (?, 'mesma-chave', 'B', 'Mesmo Apelido', ?)",
            (uid, AGORA),
        )
        conta = conn.execute("SELECT id FROM contas WHERE usuario_id = ?", (uid,)).fetchone()[0]
        conn.execute(
            "INSERT INTO importacoes (usuario_id, conta_id, formato, hash_arquivo, criada_em)"
            " VALUES (?, ?, 'csv', 'mesmo-hash', ?)",
            (uid, conta, AGORA),
        )
        conn.execute(
            "INSERT INTO categorias (usuario_id, nome, nome_normalizado, tipo)"
            " VALUES (?, 'Viagem', 'viagem', 'saida')",
            (uid,),
        )
        cat = conn.execute(
            "SELECT id FROM categorias WHERE usuario_id = ? AND nome_normalizado = 'viagem'", (uid,)
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO regras (usuario_id, padrao, sinal, categoria_id, criada_em,"
            " atualizada_em) VALUES (?, 'HOTEL', 'debito', ?, ?, ?)",
            (uid, cat, AGORA, AGORA),
        )
    # No mesmo usuario continuam unicos.
    for sql in (
        "INSERT INTO contas (usuario_id, chave, banco, criada_em)"
        " VALUES (2, 'mesma-chave', 'B', 'x')",
        "INSERT INTO contas (usuario_id, chave, banco, apelido, criada_em)"
        " VALUES (2, 'outra', 'B', 'mesmo apelido', 'x')",
        "INSERT INTO categorias (usuario_id, nome, nome_normalizado, tipo)"
        " VALUES (2, 'Viagem', 'viagem', 'saida')",
    ):
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(sql)


def _conta_e_importacao(conn, uid: int) -> tuple[int, int]:
    (conta,) = conn.execute(
        "INSERT INTO contas (usuario_id, chave, banco, criada_em) VALUES (?, ?, 'B', ?)"
        " RETURNING id",
        (uid, f"k{uid}", AGORA),
    ).fetchone()
    (imp,) = conn.execute(
        "INSERT INTO importacoes (usuario_id, conta_id, formato, hash_arquivo, criada_em)"
        " VALUES (?, ?, 'csv', ?, ?) RETURNING id",
        (uid, conta, f"h{uid}", AGORA),
    ).fetchone()
    return conta, imp


def _inserir_transacao(conn, uid, conta, imp, *, categoria=None, sugestao=None, n=0):
    conn.execute(
        "INSERT INTO transacoes (usuario_id, conta_id, importacao_id, formato, data, descricao,"
        " descricao_hash, descricao_regra, valor_centavos, hash_unico, categoria_id,"
        " sugestao_categoria_id, criada_em)"
        " VALUES (?, ?, ?, 'csv', '2026-05-01', 'D', 'd', 'D', -100, ?, ?, ?, ?)",
        (uid, conta, imp, f"u{uid}-{n}", categoria, sugestao, AGORA),
    )


def test_categoria_ou_sugestao_de_outro_usuario_viola_integridade(conn):
    conta_b, imp_b = _conta_e_importacao(conn, 2)
    conta_a, imp_a = _conta_e_importacao(conn, 1)
    cat_a = conn.execute("SELECT id FROM categorias WHERE usuario_id = 1 LIMIT 1").fetchone()[0]
    cat_b = conn.execute("SELECT id FROM categorias WHERE usuario_id = 2 LIMIT 1").fetchone()[0]
    with pytest.raises(sqlite3.IntegrityError):
        _inserir_transacao(conn, 2, conta_b, imp_b, categoria=cat_a)
    with pytest.raises(sqlite3.IntegrityError, match="sugestao_de_outro_usuario"):
        _inserir_transacao(conn, 2, conta_b, imp_b, sugestao=cat_a)
    with pytest.raises(sqlite3.IntegrityError):
        _inserir_transacao(conn, 2, conta_a, imp_b)  # conta de outro usuario
    with pytest.raises(sqlite3.IntegrityError):
        _inserir_transacao(conn, 2, conta_b, imp_a)  # importacao de outro usuario
    _inserir_transacao(conn, 2, conta_b, imp_b, categoria=cat_b, sugestao=cat_b)
    with pytest.raises(sqlite3.IntegrityError, match="sugestao_de_outro_usuario"):
        conn.execute("UPDATE transacoes SET sugestao_categoria_id = ?", (cat_a,))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO regras (usuario_id, padrao, sinal, categoria_id, criada_em,"
            " atualizada_em) VALUES (2, 'X', 'debito', ?, 'x', 'x')",
            (cat_a,),
        )
    # Excluir a categoria sugerida continua anulando a sugestao (ON DELETE SET NULL).
    outra = conn.execute(
        "INSERT INTO categorias (usuario_id, nome, nome_normalizado, tipo)"
        " VALUES (2, 'Tmp', 'tmp', 'saida') RETURNING id"
    ).fetchone()[0]
    conn.execute("UPDATE transacoes SET sugestao_categoria_id = ?", (outra,))
    conn.execute("DELETE FROM categorias WHERE id = ?", (outra,))
    assert conn.execute("SELECT sugestao_categoria_id FROM transacoes").fetchone()[0] is None


def test_sempre_existe_um_admin(conn):
    for sql in (
        "UPDATE usuarios SET estado = 'desativado' WHERE id = 1",
        "UPDATE usuarios SET papel = 'membro' WHERE id = 1",
        "DELETE FROM usuarios WHERE id = 1",
    ):
        with pytest.raises(sqlite3.IntegrityError, match="ultimo_admin"):
            conn.execute(sql)
    conn.execute("UPDATE usuarios SET estado = 'desativado' WHERE id = 2")  # membro: livre
    conn.execute("UPDATE usuarios SET papel = 'admin', estado = 'ativo' WHERE id = 2")
    conn.execute("UPDATE usuarios SET papel = 'membro' WHERE id = 1")  # ha outro admin
    with pytest.raises(sqlite3.IntegrityError, match="ultimo_admin"):
        conn.execute("UPDATE usuarios SET estado = 'desativado' WHERE id = 2")


@pytest.mark.parametrize(
    ("login", "estado", "senha"),
    [
        ("ab", "ativo", "$h$"),  # curto
        ("a" * 33, "ativo", "$h$"),  # longo
        ("Maiuscula", "ativo", "$h$"),  # gravado sempre em minusculas
        ("com espaco", "ativo", "$h$"),
        ("acento-é", "ativo", "$h$"),
        ("valido", "ativo", None),  # ativo sem senha
        ("valido", "pendente", "$h$"),  # pendente com senha
    ],
)
def test_restricoes_de_usuarios(conn, login, estado, senha):
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(
            "INSERT INTO usuarios (login, papel, estado, senha_hash, criado_em, atualizado_em)"
            " VALUES (?, 'membro', ?, ?, 'x', 'x')",
            (login, estado, senha),
        )


def test_lista_da_casa_e_pessoal_com_unicidade_por_dono(conn):
    sql = (
        "INSERT INTO ativos_acompanhados (usuario_id, codigo, nome, tipo)"
        " VALUES (?, ?, 'N', 'acao')"
    )
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(sql, (None, "^BVSP"))  # casa repetida
    conn.execute(sql, (1, "^BVSP"))  # pessoal pode repetir a casa
    conn.execute(sql, (2, "^BVSP"))
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute(sql, (2, "^BVSP"))
