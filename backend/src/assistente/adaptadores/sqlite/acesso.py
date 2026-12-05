"""Persistencia de acesso no SQLite (implementa `assistente.portas.acesso`).

Tabelas da migracao 0007: `usuarios`, `sessoes` e `codigos_acesso`. Sem regra de negocio:
validacao de login/senha, expiracao e permissoes ficam no dominio e na aplicacao. As
tabelas sao globais (nao tem escopo por usuario); quem chama decide quem pode ver o que.
Nada aqui registra login, hash, token ou codigo em log.
"""

import sqlite3
from collections.abc import Sequence
from contextlib import AbstractContextManager
from datetime import datetime

from assistente.adaptadores.sqlite.conexao import (
    Relogio,
    Sessao,
    agora_utc,
    formatar_instante,
    ler_instante,
)
from assistente.adaptadores.sqlite.repositorios import CategoriasSqlite
from assistente.portas.acesso import (
    ESTADOS_USUARIO,
    PAPEIS,
    TIPOS_CODIGO,
    CodigoAcesso,
    EstadoUsuario,
    LoginEmUso,
    PapelUsuario,
    SessaoRegistro,
    TipoCodigo,
    UltimoAdmin,
    Usuario,
)
from assistente.portas.repositorio import NaoEncontrado, ViolacaoIntegridade

__all__ = ["AcessoSqlite", "CodigosSqlite", "SessoesSqlite", "UsuariosSqlite"]

_COLUNAS_USUARIO = "id, login, nome, papel, estado, senha_hash, criado_em, atualizado_em"
_COLUNAS_SESSAO = "token_hash, usuario_id, criada_em, ultimo_uso_em"
_COLUNAS_CODIGO = (
    "id, tipo, codigo_hash, usuario_alvo_id, criado_por, expira_em, usado_em, revogado_em,"
    " criado_em"
)


def _instante_opcional(texto: str | None) -> datetime | None:
    return ler_instante(texto) if texto is not None else None


def _erro_integridade(erro: sqlite3.IntegrityError) -> Exception:
    """Traduz sem ecoar o texto do SQLite (que pode citar o login)."""
    nome = getattr(erro, "sqlite_errorname", "")
    if nome == "SQLITE_CONSTRAINT_TRIGGER" and "ultimo_admin" in str(erro):
        return UltimoAdmin("a casa precisa de pelo menos um admin")
    if nome == "SQLITE_CONSTRAINT_UNIQUE":
        return LoginEmUso("login ja usado")
    if nome == "SQLITE_CONSTRAINT_FOREIGNKEY":
        return NaoEncontrado("usuario inexistente")
    return ViolacaoIntegridade("violacao de integridade do banco")


def _exigir(valor: str, permitidos: Sequence[str], campo: str) -> str:
    if valor not in permitidos:
        raise ValueError(f"{campo} invalido")
    return valor


class UsuariosSqlite:
    def __init__(self, sessao: Sessao) -> None:
        self._s = sessao

    @staticmethod
    def _montar(linha: sqlite3.Row) -> Usuario:
        return Usuario(
            id=linha["id"],
            login=linha["login"],
            nome=linha["nome"],
            papel=linha["papel"],
            estado=linha["estado"],
            senha_hash=linha["senha_hash"],
            criado_em=ler_instante(linha["criado_em"]),
            atualizado_em=ler_instante(linha["atualizado_em"]),
        )

    def _exigir(self, usuario_id: int) -> Usuario:
        usuario = self.obter(usuario_id)
        if usuario is None:
            raise NaoEncontrado("usuario inexistente")
        return usuario

    def obter(self, usuario_id: int) -> Usuario | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_USUARIO} FROM usuarios WHERE id = ?", (usuario_id,)
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def obter_por_login(self, login: str) -> Usuario | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_USUARIO} FROM usuarios WHERE login = ?", (login,)
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def listar(self) -> list[Usuario]:
        linhas = self._s.conn.execute(f"SELECT {_COLUNAS_USUARIO} FROM usuarios ORDER BY id")
        return [self._montar(r) for r in linhas]

    def contar(self, estados: Sequence[EstadoUsuario] | None = None) -> int:
        if estados is None:
            (n,) = self._s.conn.execute("SELECT count(*) FROM usuarios").fetchone()
            return n
        valores = [_exigir(e, ESTADOS_USUARIO, "estado") for e in estados]
        if not valores:
            return 0
        (n,) = self._s.conn.execute(
            f"SELECT count(*) FROM usuarios WHERE estado IN ({','.join('?' * len(valores))})",
            tuple(valores),
        ).fetchone()
        return n

    def criar(self, login: str, nome: str | None, papel: PapelUsuario, senha_hash: str) -> Usuario:
        agora = self._s.agora_texto()
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO usuarios (login, nome, papel, estado, senha_hash, criado_em,"
                    " atualizado_em) VALUES (?, ?, ?, 'ativo', ?, ?, ?)"
                    f" RETURNING {_COLUNAS_USUARIO}",
                    (login, nome, _exigir(papel, PAPEIS, "papel"), senha_hash, agora, agora),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _erro_integridade(erro) from None
        return self._montar(linha)

    def ativar_pendente(
        self, usuario_id: int, login: str, nome: str | None, senha_hash: str
    ) -> Usuario | None:
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "UPDATE usuarios SET login = ?, nome = ?, senha_hash = ?, estado = 'ativo',"
                    " atualizado_em = ? WHERE id = ? AND estado = 'pendente'"
                    f" RETURNING {_COLUNAS_USUARIO}",
                    (login, nome, senha_hash, self._s.agora_texto(), usuario_id),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _erro_integridade(erro) from None
        return self._montar(linha) if linha is not None else None

    def atualizar(
        self,
        usuario_id: int,
        *,
        nome: str | None = None,
        papel: PapelUsuario | None = None,
        estado: EstadoUsuario | None = None,
    ) -> Usuario:
        campos: dict[str, object] = {}
        if nome is not None:
            campos["nome"] = nome
        if papel is not None:
            campos["papel"] = _exigir(papel, PAPEIS, "papel")
        if estado is not None:
            campos["estado"] = _exigir(estado, ESTADOS_USUARIO, "estado")
        with self._s.transacao():
            self._exigir(usuario_id)
            if campos:
                sets = ", ".join(f"{c} = :{c}" for c in campos)  # colunas fixas acima
                try:
                    self._s.conn.execute(
                        f"UPDATE usuarios SET {sets}, atualizado_em = :agora WHERE id = :id",
                        {**campos, "agora": self._s.agora_texto(), "id": usuario_id},
                    )
                except sqlite3.IntegrityError as erro:
                    raise _erro_integridade(erro) from None
            return self._exigir(usuario_id)

    def definir_senha(self, usuario_id: int, senha_hash: str) -> Usuario:
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "UPDATE usuarios SET senha_hash = ?, atualizado_em = ?,"
                    " estado = CASE estado WHEN 'pendente' THEN 'ativo' ELSE estado END"
                    f" WHERE id = ? RETURNING {_COLUNAS_USUARIO}",
                    (senha_hash, self._s.agora_texto(), usuario_id),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                raise _erro_integridade(erro) from None
        if linha is None:
            raise NaoEncontrado("usuario inexistente")
        return self._montar(linha)


class SessoesSqlite:
    def __init__(self, sessao: Sessao) -> None:
        self._s = sessao

    @staticmethod
    def _montar(linha: sqlite3.Row) -> SessaoRegistro:
        return SessaoRegistro(
            token_hash=linha["token_hash"],
            usuario_id=linha["usuario_id"],
            criada_em=ler_instante(linha["criada_em"]),
            ultimo_uso_em=ler_instante(linha["ultimo_uso_em"]),
        )

    def criar(self, token_hash: str, usuario_id: int) -> SessaoRegistro:
        agora = self._s.agora_texto()
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO sessoes (token_hash, usuario_id, criada_em, ultimo_uso_em)"
                    f" VALUES (?, ?, ?, ?) RETURNING {_COLUNAS_SESSAO}",
                    (token_hash, usuario_id, agora, agora),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                if getattr(erro, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_FOREIGNKEY":
                    raise NaoEncontrado("usuario inexistente") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
        return self._montar(linha)

    def obter(self, token_hash: str) -> SessaoRegistro | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_SESSAO} FROM sessoes WHERE token_hash = ?", (token_hash,)
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def tocar(self, token_hash: str) -> bool:
        cursor = self._s.conn.execute(
            "UPDATE sessoes SET ultimo_uso_em = ? WHERE token_hash = ?",
            (self._s.agora_texto(), token_hash),
        )
        return cursor.rowcount == 1

    def remover(self, token_hash: str) -> bool:
        cursor = self._s.conn.execute("DELETE FROM sessoes WHERE token_hash = ?", (token_hash,))
        return cursor.rowcount == 1

    def remover_do_usuario(self, usuario_id: int, exceto: str | None = None) -> int:
        return self._s.conn.execute(
            "DELETE FROM sessoes"
            " WHERE usuario_id = :u AND (:exceto IS NULL OR token_hash <> :exceto)",
            {"u": usuario_id, "exceto": exceto},
        ).rowcount

    def remover_sem_uso_desde(self, limite: datetime) -> int:
        return self._s.conn.execute(
            "DELETE FROM sessoes WHERE ultimo_uso_em < ?", (formatar_instante(limite),)
        ).rowcount

    def ultimo_uso_por_usuario(self) -> dict[int, datetime]:
        linhas = self._s.conn.execute(
            "SELECT usuario_id, max(ultimo_uso_em) AS ultimo FROM sessoes GROUP BY usuario_id"
        )
        return {r["usuario_id"]: ler_instante(r["ultimo"]) for r in linhas}


class CodigosSqlite:
    def __init__(self, sessao: Sessao) -> None:
        self._s = sessao

    @staticmethod
    def _montar(linha: sqlite3.Row) -> CodigoAcesso:
        return CodigoAcesso(
            id=linha["id"],
            tipo=linha["tipo"],
            codigo_hash=linha["codigo_hash"],
            usuario_alvo_id=linha["usuario_alvo_id"],
            criado_por=linha["criado_por"],
            expira_em=ler_instante(linha["expira_em"]),
            usado_em=_instante_opcional(linha["usado_em"]),
            revogado_em=_instante_opcional(linha["revogado_em"]),
            criado_em=ler_instante(linha["criado_em"]),
        )

    def criar(
        self,
        tipo: TipoCodigo,
        codigo_hash: str,
        criado_por: int,
        expira_em: datetime,
        usuario_alvo_id: int | None = None,
    ) -> CodigoAcesso:
        with self._s.transacao():
            try:
                linha = self._s.conn.execute(
                    "INSERT INTO codigos_acesso (tipo, codigo_hash, usuario_alvo_id, criado_por,"
                    " expira_em, criado_em) VALUES (?, ?, ?, ?, ?, ?)"
                    f" RETURNING {_COLUNAS_CODIGO}",
                    (
                        _exigir(tipo, TIPOS_CODIGO, "tipo"),
                        codigo_hash,
                        usuario_alvo_id,
                        criado_por,
                        formatar_instante(expira_em),
                        self._s.agora_texto(),
                    ),
                ).fetchone()
            except sqlite3.IntegrityError as erro:
                if getattr(erro, "sqlite_errorname", "") == "SQLITE_CONSTRAINT_FOREIGNKEY":
                    raise NaoEncontrado("usuario inexistente") from None
                raise ViolacaoIntegridade("violacao de integridade do banco") from None
        return self._montar(linha)

    def obter(self, codigo_id: int) -> CodigoAcesso | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_CODIGO} FROM codigos_acesso WHERE id = ?", (codigo_id,)
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def obter_valido(self, tipo: TipoCodigo, codigo_hash: str) -> CodigoAcesso | None:
        linha = self._s.conn.execute(
            f"SELECT {_COLUNAS_CODIGO} FROM codigos_acesso"
            " WHERE tipo = ? AND codigo_hash = ? AND usado_em IS NULL AND revogado_em IS NULL"
            " AND expira_em > ?",
            (tipo, codigo_hash, self._s.agora_texto()),
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def consumir(self, tipo: TipoCodigo, codigo_hash: str) -> CodigoAcesso | None:
        agora = self._s.agora_texto()
        linha = self._s.conn.execute(
            "UPDATE codigos_acesso SET usado_em = :agora"
            " WHERE tipo = :tipo AND codigo_hash = :hash AND usado_em IS NULL"
            " AND revogado_em IS NULL AND expira_em > :agora"
            f" RETURNING {_COLUNAS_CODIGO}",
            {"agora": agora, "tipo": tipo, "hash": codigo_hash},
        ).fetchone()
        return self._montar(linha) if linha is not None else None

    def revogar(self, codigo_id: int) -> bool:
        cursor = self._s.conn.execute(
            "UPDATE codigos_acesso SET revogado_em = ?"
            " WHERE id = ? AND usado_em IS NULL AND revogado_em IS NULL",
            (self._s.agora_texto(), codigo_id),
        )
        return cursor.rowcount == 1

    def revogar_pendentes_do_alvo(self, usuario_alvo_id: int) -> int:
        agora = self._s.agora_texto()
        return self._s.conn.execute(
            "UPDATE codigos_acesso SET revogado_em = :agora"
            " WHERE tipo = 'redefinicao' AND usuario_alvo_id = :alvo AND usado_em IS NULL"
            " AND revogado_em IS NULL AND expira_em > :agora",
            {"agora": agora, "alvo": usuario_alvo_id},
        ).rowcount

    def listar(self, tipo: TipoCodigo | None = None) -> list[CodigoAcesso]:
        linhas = self._s.conn.execute(
            f"SELECT {_COLUNAS_CODIGO} FROM codigos_acesso"
            " WHERE (:tipo IS NULL OR tipo = :tipo) ORDER BY id",
            {"tipo": tipo},
        )
        return [self._montar(r) for r in linhas]


class AcessoSqlite:
    """Os tres repositorios de acesso sobre UMA sessao (mesma conexao e transacao).

    Para gravar junto com os repositorios financeiros (ex.: criar usuario e semear as
    categorias dele), passe a sessao do `BancoSqlite`: `AcessoSqlite(sessao=banco.sessao)`.
    """

    def __init__(
        self,
        conn: sqlite3.Connection | None = None,
        relogio: Relogio = agora_utc,
        *,
        sessao: Sessao | None = None,
    ) -> None:
        if sessao is None:
            if conn is None:
                raise ValueError("informe conn ou sessao")
            sessao = Sessao(conn, relogio)
        self._sessao = sessao
        self.usuarios = UsuariosSqlite(sessao)
        self.sessoes = SessoesSqlite(sessao)
        self.codigos = CodigosSqlite(sessao)

    def transacao(self) -> AbstractContextManager[None]:
        return self._sessao.transacao()

    def semear_categorias(self, usuario_id: int) -> int:
        """Semeia as 17 categorias padrao de `usuario_id` na MESMA conexao/transacao (aceite
        de convite: criar o usuario e semear e uma operacao so)."""
        return CategoriasSqlite(self._sessao, usuario_id).semear_padrao()
