"""Meta mensal de gasto por categoria (RF-04). Dinheiro em centavos inteiros."""

from dataclasses import dataclass

__all__ = ["LIMITE_MAXIMO_CENTAVOS", "Orcamento"]

LIMITE_MAXIMO_CENTAVOS = 10**12


@dataclass(frozen=True, slots=True)
class Orcamento:
    categoria_id: int
    limite_centavos: int
