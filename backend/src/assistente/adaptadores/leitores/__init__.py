"""Leitores de extrato (OFX e CSV com perfil) que implementam `portas.leitor_extrato`."""

from assistente.adaptadores.leitores.csv import LeitorCsv
from assistente.adaptadores.leitores.ofx import LeitorOfx
from assistente.adaptadores.leitores.perfil_csv import (
    PerfilCsv,
    PerfilInvalido,
    PerfilNaoEncontrado,
    carregar_perfil,
    listar_perfis,
)
from assistente.portas.leitor_extrato import LeitoresExtrato

__all__ = [
    "LeitorCsv",
    "LeitorOfx",
    "PerfilCsv",
    "PerfilInvalido",
    "PerfilNaoEncontrado",
    "carregar_perfil",
    "leitores_extrato",
    "listar_perfis",
]


def leitores_extrato(perfil: PerfilCsv | None = None) -> LeitoresExtrato:
    """Monta os leitores concretos: OFX sempre; CSV so com `perfil`."""
    return LeitoresExtrato(ofx=LeitorOfx(), csv=LeitorCsv(perfil) if perfil is not None else None)
