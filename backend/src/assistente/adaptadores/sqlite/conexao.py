"""Conexao SQLite, migracoes numeradas, transacoes (unidade de trabalho) e segredo local.

- `conectar`: WAL, `foreign_keys=ON`, `busy_timeout`; sem transacoes implicitas.
- `aplicar_migracoes`: aplica `migracoes/NNNN_*.sql` (lidos via importlib.resources)
  ainda nao registrados em `schema_versao`; cada migracao roda em `BEGIN IMMEDIATE`,
  entao e idempotente e segura com dois processos subindo ao mesmo tempo. Cabecalhos
  `-- requer: copia_de_seguranca, fk_desligadas` pedem copia `.bak` antes e FKs
  desligadas durante a migracao (reconstrucao de tabelas).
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
    "REQUER_COPIA",
    "REQUER_FK_DESLIGADAS",
    "ErroMigracao",
    "Relogio",
    "Sessao",
    "agora_utc",
    "aplicar_migracoes",
    "arquivo_do_banco",
    "caminho_copia",
    "caminho_segredo",
    "carregar_segredo",
    "conectar",
    "formatar_instante",
    "ler_instante",
    "migracoes_disponiveis",
    "requisitos",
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


_REQUER = re.compile(r"^--\s*requer:\s*(?P<itens>.+?)\s*$", re.MULTILINE)
REQUER_COPIA = "copia_de_seguranca"
REQUER_FK_DESLIGADAS = "fk_desligadas"
_REQUISITOS_CONHECIDOS = frozenset({REQUER_COPIA, REQUER_FK_DESLIGADAS})


class ErroMigracao(RuntimeError):
    """Migracao recusada ou desfeita (copia de seguranca falhou, FK orfa, requisito
    desconhecido). Nada da migracao fica gravado."""


def requisitos(sql: str) -> frozenset[str]:
    """Cabecalhos `-- requer: a, b` da migracao. Requisito desconhecido -> `ErroMigracao`
    (melhor recusar do que aplicar sem a protecao pedida)."""
    itens = {
        item.strip()
        for m in _REQUER.finditer(sql)
        for item in m["itens"].split(",")
        if item.strip()
    }
    desconhecidos = itens - _REQUISITOS_CONHECIDOS
    if desconhecidos:
        raise ErroMigracao(f"requisito de migracao desconhecido: {sorted(desconhecidos)}")
    return frozenset(itens)


def arquivo_do_banco(conn: sqlite3.Connection) -> Path | None:
    """Arquivo do banco `main` da conexao; None em banco em memoria/temporario."""
    for linha in conn.execute("PRAGMA database_list"):
        if linha[1] == "main":
            return Path(linha[2]) if linha[2] else None
    return None


def caminho_copia(caminho_db: Path | str, versao: int) -> Path:
    return Path(f"{caminho_db}.antes-{versao:04d}.bak")


def _copiar_banco(conn: sqlite3.Connection, versao: int) -> Path | None:
    """Copia consistente (API de backup do SQLite, inclui o WAL) para `<db>.antes-NNNN.bak`.

    Grava num temporario na mesma pasta e publica com `os.replace` (nunca deixa copia
    pela metade). Em banco em memoria nao ha o que copiar (devolve None)."""
    arquivo = arquivo_do_banco(conn)
    if arquivo is None:
        return None
    destino = caminho_copia(arquivo, versao)
    temporario = destino.with_name(destino.name + ".tmp")
    try:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temporario)
        copia = sqlite3.connect(temporario)
        try:
            conn.backup(copia)
        finally:
            copia.close()
        os.replace(temporario, destino)
    except (OSError, sqlite3.Error) as erro:
        with contextlib.suppress(OSError):
            os.unlink(temporario)
        raise ErroMigracao(
            f"copia de seguranca da migracao {versao:04d} falhou ({type(erro).__name__})"
        ) from None
    return destino


def _pendente(conn: sqlite3.Connection, versao: int) -> bool:
    ja = conn.execute("SELECT 1 FROM schema_versao WHERE versao = ?", (versao,))
    return ja.fetchone() is None


def _aplicar_uma(
    conn: sqlite3.Connection, versao: int, sql: str, exigidos: frozenset[str], relogio: Relogio
) -> bool:
    """Aplica UMA migracao em `BEGIN IMMEDIATE`; devolve se aplicou agora."""
    fk_desligadas = REQUER_FK_DESLIGADAS in exigidos
    if fk_desligadas:
        # So tem efeito FORA de transacao; com FKs ligadas, DROP TABLE faria DELETE implicito
        # e cascatas nas tabelas filhas durante a reconstrucao.
        conn.execute("PRAGMA foreign_keys = OFF")
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            if not _pendente(conn, versao):  # outro processo aplicou antes do lock
                conn.execute("COMMIT")
                return False
            for comando in _comandos(sql):
                conn.execute(comando)
            if fk_desligadas and conn.execute("PRAGMA foreign_key_check").fetchone():
                raise ErroMigracao(f"migracao {versao:04d} deixaria chaves estrangeiras orfas")
            conn.execute(
                "INSERT INTO schema_versao (versao, aplicada_em) VALUES (?, ?)",
                (versao, formatar_instante(relogio())),
            )
            conn.execute("COMMIT")
            return True
        except BaseException:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
    finally:
        if fk_desligadas:
            conn.execute("PRAGMA foreign_keys = ON")


def aplicar_migracoes(
    conn: sqlite3.Connection, relogio: Relogio = agora_utc, *, ate: int | None = None
) -> list[int]:
    """Aplica as migracoes pendentes; devolve as versoes aplicadas agora (idempotente).

    `ate` limita as versoes consideradas (ex.: montar um banco da Fase 2 nos testes ou
    abrir uma copia `.antes-0007.bak` restaurada). Cabecalhos `-- requer:` (RF-02):
    - `copia_de_seguranca`: antes do BEGIN, grava `<db>.antes-NNNN.bak` (so se a versao
      estiver pendente; pulada em banco em memoria e em banco novo, sem nenhuma migracao
      anterior). Falha na copia -> nada e aplicado.
    - `fk_desligadas`: FKs desligadas fora da transacao, `foreign_key_check` antes do
      COMMIT (violacao -> ROLLBACK e `ErroMigracao`) e FKs religadas no fim, sempre.
    """
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_versao ("
        " versao INTEGER PRIMARY KEY, aplicada_em TEXT NOT NULL) STRICT"
    )
    disponiveis = [(v, sql) for v, sql in migracoes_disponiveis() if ate is None or v <= ate]
    maior_conhecida = disponiveis[-1][0] if disponiveis else 0
    (maior_aplicada,) = conn.execute(
        "SELECT coalesce(max(versao), 0) FROM schema_versao"
    ).fetchone()
    if maior_aplicada > maior_conhecida:
        raise RuntimeError("banco tem migracoes mais novas que este codigo")

    aplicadas: list[int] = []
    for versao, sql in disponiveis:
        if not _pendente(conn, versao):
            continue
        exigidos = requisitos(sql)
        if REQUER_COPIA in exigidos and maior_aplicada > 0:  # banco novo: nada a proteger
            _copiar_banco(conn, versao)
        if _aplicar_uma(conn, versao, sql, exigidos, relogio):
            aplicadas.append(versao)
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
