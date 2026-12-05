"""Teste estatico do escopo por usuario (Fase 3a, RF-09).

Todo comando SQL dos repositorios SQLite que cita uma tabela com escopo precisa citar
`usuario_id` (direto ou num JOIN/subconsulta). As excecoes sao explicitas e comentadas;
uma excecao que deixar de ser usada tambem falha (lista sempre enxuta).

O comando e o texto literal do 1o argumento de `execute`/`executemany` (concatenacao
implicita e as partes fixas de f-strings), entao `usuario_id` precisa estar no proprio SQL.
"""

import ast
import re
from pathlib import Path

import pytest

SQLITE = Path(__file__).resolve().parents[2] / "src" / "assistente" / "adaptadores" / "sqlite"
ARQUIVOS = ("repositorios.py", "fila.py")

# Tabelas com `usuario_id` (ou escopo por JOIN: `orcamentos`, `saldos_informados`).
# `\b` nao separa `_`: `importacao_transacoes` e `tarefa_itens` nao casam.
_TABELAS = re.compile(
    r"\b(contas|importacoes|transacoes|categorias|regras|resumo_diario|tarefas"
    r"|orcamentos|saldos_informados)\b"
)
_SQL = re.compile(r"\b(SELECT|INSERT|UPDATE|DELETE)\b")

# (arquivo, Classe.metodo) -> por que o SQL nao filtra por usuario. Mantida curta.
EXCECOES: dict[tuple[str, str], str] = {
    # Manutencao do banco inteiro: `resumo_diario` e derivada de `transacoes` (sem dado
    # exposto); `abrir_banco` confere e reconstroi na subida para todos os usuarios.
    ("repositorios.py", "TransacoesSqlite.resumo_diario_consistente"): "manutencao global",
    ("repositorios.py", "TransacoesSqlite.reconstruir_resumo_diario"): "manutencao global",
    # Operacoes do worker: atendem todos os usuarios. A tarefa reivindicada traz o dono
    # (`usuario_id`) e o processamento usa o repositorio com o escopo dele (RF-10).
    ("fila.py", "FilaSqlite.reivindicar"): "worker global",
    ("fila.py", "FilaSqlite._exigir_reivindicacao"): "worker global (por id reivindicado)",
    ("fila.py", "FilaSqlite._devolver_itens"): "worker global (itens da propria tarefa)",
    ("fila.py", "FilaSqlite._falhar"): "worker global (por id reivindicado)",
    ("fila.py", "FilaSqlite._reagendar"): "worker global (por id reivindicado)",
    ("fila.py", "FilaSqlite.concluir"): "worker global (por id reivindicado)",
    ("fila.py", "FilaSqlite.registrar_json_invalido"): "worker global (por id reivindicado)",
    ("fila.py", "FilaSqlite.recuperar_presas"): "worker global (tarefas presas de todos)",
    # Tarefa sem itens (coleta de mercado) e da casa: `usuario_id` nulo de proposito.
    ("fila.py", "FilaSqlite.enfileirar_tarefa"): "tarefa da casa (mercado)",
    # So le `tarefa_itens` dos ids informados (ja do usuario ou da tarefa reivindicada).
    ("fila.py", "FilaSqlite._ativos_entre"): "ids ja filtrados pelo chamador",
}


def _texto_sql(no: ast.expr) -> str | None:
    """Partes literais do SQL (constantes e f-strings, com ou sem parenteses)."""
    if isinstance(no, ast.Constant) and isinstance(no.value, str):
        return no.value
    if isinstance(no, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else "{}" for v in no.values)
    if isinstance(no, ast.BinOp) and isinstance(no.op, ast.Add):
        esquerda, direita = _texto_sql(no.left), _texto_sql(no.right)
        if esquerda is not None and direita is not None:
            return esquerda + direita
    return None


def comandos_sem_escopo(fonte: str) -> list[tuple[str, int, str]]:
    """(Classe.metodo, linha, sql) de cada SQL com tabela de escopo e sem `usuario_id`."""
    arvore = ast.parse(fonte)
    achados: list[tuple[str, int, str]] = []

    def visitar(no: ast.AST, pilha: tuple[str, ...]) -> None:
        for filho in ast.iter_child_nodes(no):
            if isinstance(filho, ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef):
                visitar(filho, (*pilha, filho.name))
                continue
            if (
                isinstance(filho, ast.Call)
                and isinstance(filho.func, ast.Attribute)
                and filho.func.attr in {"execute", "executemany"}
                and filho.args
            ):
                sql = _texto_sql(filho.args[0])
                if (
                    sql is not None
                    and _SQL.search(sql)
                    and _TABELAS.search(sql)
                    and "usuario_id" not in sql
                ):
                    achados.append((".".join(pilha[:2]), filho.lineno, " ".join(sql.split())))
            visitar(filho, pilha)

    visitar(arvore, ())
    return achados


@pytest.mark.parametrize("arquivo", ARQUIVOS)
def test_todo_sql_com_tabela_de_escopo_cita_usuario_id(arquivo):
    achados = comandos_sem_escopo((SQLITE / arquivo).read_text(encoding="utf-8"))
    sem_excecao = [a for a in achados if (arquivo, a[0]) not in EXCECOES]
    assert sem_excecao == [], (
        "SQL sem `usuario_id` numa tabela com escopo (filtre pelo usuario ou, se for "
        f"mesmo global, documente em EXCECOES): {sem_excecao}"
    )


def test_excecoes_estao_em_uso():
    usadas = {
        (arquivo, metodo)
        for arquivo in ARQUIVOS
        for metodo, _, _ in comandos_sem_escopo((SQLITE / arquivo).read_text(encoding="utf-8"))
    }
    assert set(EXCECOES) - usadas == set(), "excecao obsoleta: remova da lista"


def test_detector_acusa_sql_sem_usuario_id():
    fonte = """
class RepoX:
    def listar(self):
        return self._s.conn.execute("SELECT id FROM transacoes" " WHERE data >= ?", (1,))

    def ok(self):
        return self._s.conn.execute(f"SELECT {COLS} FROM categorias WHERE usuario_id = ?")

    def via_join(self):
        return self._s.conn.execute(
            "SELECT o.categoria_id FROM orcamentos o JOIN categorias c ON c.id = o.categoria_id"
            " WHERE c.usuario_id = ?"
        )

    def apagar(self):
        self._s.conn.execute(f"DELETE FROM regras WHERE id = ?{extra}")

    def sem_tabela(self):
        self._s.conn.execute("DELETE FROM importacao_transacoes WHERE importacao_id = ?")
"""
    achados = comandos_sem_escopo(fonte)
    assert [(m, sql) for m, _, sql in achados] == [
        ("RepoX.listar", "SELECT id FROM transacoes WHERE data >= ?"),
        ("RepoX.apagar", "DELETE FROM regras WHERE id = ?{}"),
    ]
