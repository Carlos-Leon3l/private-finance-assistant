"""Conexao SQLite, migracoes numeradas, transacoes (unidade de trabalho) e segredo local.

- `conectar`: WAL, `foreign_keys=ON`, `busy_timeout`; sem transacoes implicitas.
- `aplicar_migracoes`: aplica `migracoes/NNNN_*.sql` (lidos via importlib.resources)
  ainda nao registrados em `schema_versao`; cada migracao roda em `BEGIN IMMEDIATE`,
  entao e idempotente e segura com dois processos subindo ao mesmo tempo.
- `Sessao.transacao`: bloco atomico; blocos aninhados viram SAVEPOINTs.
- `carregar_segredo`: `ASSISTENTE_SEGREDO` ou arquivo `<db>.segredo` gerado uma vez.

Uma conexao (e a `Sessao` sobre ela) nao deve ser usada por duas threads ao mesmo
tempo: use uma por thread/requisicao/worker.
"""

import contextlib
import os
import re
import secrets
import sqlite3
import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from importlib import resources
from pathlib import Path

from assistente.dominio.normalizacao import normalizar_para_hash_v1

__all__ = [
    "BUSY_TIMEOUT_MS",
    "MEMORIA",
    "Relogio",
    "Sessao",
    "agora_utc",
    "aplicar_migracoes",
    "caminho_segredo",
    "carregar_segredo",
    "conectar",
    "formatar_instante",
    "ler_instante",
    "migracoes_disponiveis",
]

BUSY_TIMEOUT_MS = 5000
MEMORIA = ":memory:"
_ARQUIVO_MIGRACAO = re.compile(r"^(?P<versao>\d{4})_[a-z0-9_]+\.sql$", re.ASCII)
_FORMATO_INSTANTE = "%Y-%m-%dT%H:%M:%S.%fZ"

Relogio = Callable[[], datetime]


def agora_utc() -> datetime:
    return datetime.now(UTC)


def formatar_instante(instante: datetime) -> str:
    """Texto UTC de largura fixa: a ordem lexicografica coincide com a cronologica."""
    if instante.tzinfo is None:
        instante = instante.replace(tzinfo=UTC)
    return instante.astimezone(UTC).strftime(_FORMATO_INSTANTE)


def ler_instante(texto: str) -> datetime:
    return datetime.strptime(texto, _FORMATO_INSTANTE).replace(tzinfo=UTC)


def _norm_v1(texto: object) -> str | None:
    return normalizar_para_hash_v1(texto) if isinstance(texto, str) else None


def conectar(caminho: Path | str) -> sqlite3.Connection:
    """Abre o banco com WAL + foreign_keys + busy_timeout e sem transacoes implicitas."""
    alvo = str(caminho)
    if alvo != MEMORIA:
        Path(alvo).parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(
        alvo,
        timeout=BUSY_TIMEOUT_MS / 1000,
        isolation_level=None,
        check_same_thread=False,
    )
    conn.row_factory = sqlite3.Row
    conn.execute(f"PRAGMA busy_timeout = {BUSY_TIMEOUT_MS}")
    conn.execute("PRAGMA foreign_keys = ON")
    if alvo != MEMORIA:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
    conn.create_function("norm_v1", 1, _norm_v1, deterministic=True)
    return conn


# ----------------------------------------------------------------------- migracoes


def migracoes_disponiveis() -> list[tuple[int, str]]:
    """Lista (versao, sql) das migracoes empacotadas, em ordem crescente de versao."""
    pasta = resources.files("assistente.adaptadores.sqlite").joinpath("migracoes")
    encontradas: dict[int, str] = {}
    for item in pasta.iterdir():
        m = _ARQUIVO_MIGRACAO.match(item.name)
        if m is None:
            continue
        versao = int(m["versao"])
        if versao in encontradas:
            raise RuntimeError(f"migracao {versao:04d} duplicada")
        encontradas[versao] = item.read_text(encoding="utf-8")
    return sorted(encontradas.items())


def _comandos(sql: str) -> Iterator[str]:
    """Divide um script em comandos completos (respeita BEGIN...END de gatilhos)."""
    atual = ""
    for linha in sql.splitlines(keepends=True):
        atual += linha
        if sqlite3.complete_statement(atual):
            yield atual
            atual = ""
    if re.sub(r"--[^\n]*", "", atual).strip():
        raise RuntimeError("migracao termina com comando incompleto")


def aplicar_migracoes(conn: sqlite3.Connection, relogio: Relogio = agora_utc) -> list[int]:
    """Aplica as migracoes pendentes; devolve as versoes aplicadas agora (idempotente)."""
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_versao ("
        " versao INTEGER PRIMARY KEY, aplicada_em TEXT NOT NULL) STRICT"
    )
    disponiveis = migracoes_disponiveis()
    maior_conhecida = disponiveis[-1][0] if disponiveis else 0
    (maior_aplicada,) = conn.execute(
        "SELECT coalesce(max(versao), 0) FROM schema_versao"
    ).fetchone()
    if maior_aplicada > maior_conhecida:
        raise RuntimeError("banco tem migracoes mais novas que este codigo")

    aplicadas: list[int] = []
    for versao, sql in disponiveis:
        conn.execute("BEGIN IMMEDIATE")
        try:
            ja = conn.execute("SELECT 1 FROM schema_versao WHERE versao = ?", (versao,))
            if ja.fetchone() is None:
                for comando in _comandos(sql):
                    conn.execute(comando)
                conn.execute(
                    "INSERT INTO schema_versao (versao, aplicada_em) VALUES (?, ?)",
                    (versao, formatar_instante(relogio())),
                )
                aplicadas.append(versao)
            conn.execute("COMMIT")
        except BaseException:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
    return aplicadas


# ---------------------------------------------------------------------- transacoes


class Sessao:
    """Conexao + relogio + controle de transacao compartilhados pelos repositorios."""

    def __init__(self, conn: sqlite3.Connection, relogio: Relogio = agora_utc) -> None:
        self.conn = conn
        self._relogio = relogio
        self._profundidade = 0

    def agora(self) -> datetime:
        return self._relogio()

    def agora_texto(self) -> str:
        return formatar_instante(self._relogio())

    @contextmanager
    def transacao(self) -> Iterator[None]:
        """Bloco atomico. O mais externo usa `BEGIN IMMEDIATE`; os internos, SAVEPOINT."""
        if self._profundidade == 0:
            self.conn.execute("BEGIN IMMEDIATE")
            self._profundidade = 1
            try:
                yield
                self.conn.execute("COMMIT")
            except BaseException:
                if self.conn.in_transaction:
                    self.conn.execute("ROLLBACK")
                raise
            finally:
                self._profundidade = 0
            return

        nome = f"sp_{self._profundidade}"
        self.conn.execute(f"SAVEPOINT {nome}")
        self._profundidade += 1
        try:
            yield
        except BaseException:
            if self.conn.in_transaction:
                self.conn.execute(f"ROLLBACK TO {nome}")
                self.conn.execute(f"RELEASE {nome}")
            raise
        else:
            self.conn.execute(f"RELEASE {nome}")
        finally:
            self._profundidade -= 1


# ------------------------------------------------------------------------- segredo


def caminho_segredo(caminho_db: Path | str) -> Path:
    return Path(f"{caminho_db}.segredo")


def _publicar_sem_sobrescrever(origem: Path, destino: Path) -> None:
    """Torna `origem` visivel como `destino` de forma atomica, sem sobrescrever.

    `os.link` falha com FileExistsError se `destino` existir (POSIX e NTFS). Em sistemas
    de arquivos sem hard link, no Windows `os.rename` tambem nunca sobrescreve.
    """
    try:
        os.link(origem, destino)
    except FileExistsError:
        raise
    except OSError:
        if os.name != "nt":
            raise
        os.rename(origem, destino)


def carregar_segredo(caminho_db: Path | str, segredo: str | None = None) -> bytes:
    """Segredo do HMAC das contas (RNF-06). Nunca e registrado em log.

    Ordem: `segredo` explicito (ASSISTENTE_SEGREDO) -> arquivo `<db>.segredo` existente
    -> gera um novo (32 bytes aleatorios) e grava o arquivo uma unica vez.

    A criacao e atomica: o segredo e escrito por completo (com fsync) num arquivo
    temporario na mesma pasta e so entao publicado com link/rename sem sobrescrever.
    Um processo morto no meio nunca deixa `<db>.segredo` vazio, e dois processos
    concorrentes acabam usando o mesmo segredo (o primeiro a publicar vence).
    """
    if segredo:
        return segredo.encode("utf-8")
    if str(caminho_db) == MEMORIA:
        return secrets.token_hex(32).encode("ascii")

    arquivo = caminho_segredo(caminho_db)
    if not arquivo.exists():
        arquivo.parent.mkdir(parents=True, exist_ok=True)
        descritor, temporario = tempfile.mkstemp(
            dir=arquivo.parent, prefix=f".{arquivo.name}.", suffix=".tmp"
        )
        try:
            with os.fdopen(descritor, "w", encoding="ascii") as f:
                f.write(secrets.token_hex(32))
                f.flush()
                os.fsync(f.fileno())
            with contextlib.suppress(FileExistsError):
                _publicar_sem_sobrescrever(Path(temporario), arquivo)
        finally:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(temporario)

    conteudo = arquivo.read_text(encoding="ascii").strip()
    if not conteudo:
        raise RuntimeError("arquivo de segredo vazio; remova-o ou defina ASSISTENTE_SEGREDO")
    return conteudo.encode("ascii")
