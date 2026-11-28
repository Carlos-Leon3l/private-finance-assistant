"""Escolha da regra vencedora para uma transacao (RF-05.1), usada na importacao e na
reaplicacao de regras apos correcao manual (RF-06): uma unica logica nos dois fluxos."""

from collections.abc import Iterable

from assistente.dominio.regra import Regra
from assistente.dominio.transacao import Sinal

__all__ = ["escolher_regra", "ordenar_regras"]


def ordenar_regras(regras: Iterable[Regra]) -> list[Regra]:
    """Padrao mais longo primeiro; empate pelo id (mais antiga primeiro)."""
    return sorted(regras, key=lambda r: (-len(r.padrao), r.id or 0))


def escolher_regra(
    regras_ordenadas: Iterable[Regra], descricao_regra: str, sinal: Sinal
) -> Regra | None:
    """Primeira regra (de `ordenar_regras`) do mesmo `sinal` cujo padrao esta contido em
    `descricao_regra` (ja normalizada por `normalizar_para_regra`), ou None."""
    for regra in regras_ordenadas:
        if regra.sinal is sinal and regra.padrao in descricao_regra:
            return regra
    return None
