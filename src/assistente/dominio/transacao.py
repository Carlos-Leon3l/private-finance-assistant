"""Transacao de conta corrente e seus estados (RF-05)."""

from dataclasses import dataclass
from datetime import date
from enum import StrEnum

__all__ = ["Estado", "Origem", "Sinal", "Transacao"]


class Sinal(StrEnum):
    DEBITO = "debito"
    CREDITO = "credito"


class Estado(StrEnum):
    SEM_CATEGORIA = "sem_categoria"
    NA_FILA = "na_fila"
    CLASSIFICADA = "classificada"
    PENDENTE_REVISAO = "pendente_revisao"


class Origem(StrEnum):
    REGRA = "regra"
    IA = "ia"
    USUARIO = "usuario"


@dataclass(frozen=True, slots=True)
class Transacao:
    """Lancamento em centavos: negativo = debito (saida de dinheiro), positivo = credito.

    Valor zero e tratado como credito (sem efeito nas metricas).
    """

    id: int | None
    conta_id: int
    data: date
    descricao: str
    valor_centavos: int
    categoria_id: int | None = None
    origem: Origem | None = None
    estado: Estado = Estado.SEM_CATEGORIA
    possivel_duplicata: bool = False

    def __post_init__(self) -> None:
        if not isinstance(self.valor_centavos, int) or isinstance(self.valor_centavos, bool):
            raise TypeError("valor_centavos deve ser int (centavos), nunca float")
        # `datetime` e subclasse de `date`: rejeitar para evitar mes errado por fuso.
        if type(self.data) is not date:
            raise TypeError("data deve ser datetime.date (nao datetime)")

    @property
    def sinal(self) -> Sinal:
        return Sinal.DEBITO if self.valor_centavos < 0 else Sinal.CREDITO
