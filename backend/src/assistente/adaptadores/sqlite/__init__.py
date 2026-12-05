"""Adaptador SQLite (stdlib `sqlite3`): conexao, migracoes, repositorios, fila, mercado e acesso."""

from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.adaptadores.sqlite.fila import FilaSqlite
from assistente.adaptadores.sqlite.mercado import MercadoSqlite
from assistente.adaptadores.sqlite.repositorios import (
    BancoSqlite,
    abrir_banco,
    abrir_banco_da_config,
)

__all__ = [
    "AcessoSqlite",
    "BancoSqlite",
    "FilaSqlite",
    "MercadoSqlite",
    "abrir_banco",
    "abrir_banco_da_config",
]
