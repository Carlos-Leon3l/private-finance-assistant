"""Regra de classificacao derivada de correcoes manuais (RF-05.1 / RF-06)."""

from dataclasses import dataclass

from assistente.dominio.transacao import Sinal

__all__ = ["Regra"]


@dataclass(frozen=True, slots=True)
class Regra:
    """`padrao` (ja normalizado por `normalizar_para_regra`) contido na descricao
    normalizada de uma transacao do mesmo `sinal` -> aplica `categoria_id`."""

    id: int | None
    padrao: str
    sinal: Sinal
    categoria_id: int
    ativa: bool = True
