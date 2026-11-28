"""Adaptador SQLite (stdlib `sqlite3`): conexao, migracoes, repositorios e fila."""

from assistente.adaptadores.sqlite.fila import FilaSqlite
from assistente.adaptadores.sqlite.repositorios import (
    BancoSqlite,
    abrir_banco,
    abrir_banco_da_config,
)

__all__ = ["BancoSqlite", "FilaSqlite", "abrir_banco", "abrir_banco_da_config"]
