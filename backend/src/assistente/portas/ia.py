"""Portas de IA local: classificacao (RF-05.2, RF-05.5, RNF-04) e redacao do briefing
(Fase 2, RF-06).

A aplicacao valida o nome da categoria contra a lista permitida (RF-05.3); o adaptador
apenas devolve o que a IA respondeu para os ids pedidos. No briefing, o adaptador so
devolve o texto da IA; o dominio interpreta o JSON e confere os numeros.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Protocol

from assistente.dominio.transacao import Sinal

__all__ = [
    "CODIGOS_ERRO_IA",
    "ClassificadorIA",
    "ErroIA",
    "ItemClassificacao",
    "RedatorIA",
    "RespostaItem",
]

# Codigos fixos; HTTP usa o formato "http_<status>" (ex.: "http_503").
CODIGOS_ERRO_IA = frozenset({"timeout", "rede", "json_invalido", "resposta_vazia"})


@dataclass(frozen=True, slots=True)
class ItemClassificacao:
    id: int
    descricao: str
    sinal: Sinal


@dataclass(frozen=True, slots=True)
class RespostaItem:
    """Sugestao da IA. `confianca` nao e dinheiro: float em [0, 1] (limitado na criacao)."""

    id: int
    categoria: str
    confianca: float

    def __post_init__(self) -> None:
        confianca = float(self.confianca)
        if confianca != confianca:  # NaN
            confianca = 0.0
        object.__setattr__(self, "confianca", min(1.0, max(0.0, confianca)))


class ErroIA(Exception):
    """Falha da IA com codigo sanitizado; `str()` devolve so o codigo (RNF-01)."""

    def __init__(self, codigo: str) -> None:
        if codigo not in CODIGOS_ERRO_IA and not _codigo_http_valido(codigo):
            raise ValueError("codigo de erro de IA desconhecido")
        super().__init__(codigo)
        self.codigo = codigo

    def __str__(self) -> str:
        return self.codigo

    def __repr__(self) -> str:
        return f"ErroIA({self.codigo!r})"


def _codigo_http_valido(codigo: str) -> bool:
    prefixo, _, status = codigo.partition("_")
    return prefixo == "http" and len(status) == 3 and status.isdigit()


class ClassificadorIA(Protocol):
    def classificar(
        self,
        itens: Sequence[ItemClassificacao],
        categorias_por_sinal: Mapping[Sinal, Sequence[str]],
    ) -> list[RespostaItem]:
        """Classifica um lote; levanta `ErroIA` em falha de rede/HTTP/formato."""
        ...

    def esta_online(self) -> bool: ...


class RedatorIA(Protocol):
    """Redige o resumo do dia a partir de FATOS publicos ja formatados (RF-06).

    `sistema` e a instrucao fixa, `fatos` o texto montado pelo codigo (cotacoes,
    indicadores e manchetes; nunca dado do usuario) e `max_tokens` o limite da saida.
    Devolve o texto cru da IA (sem o bloco `<think>`); falha -> `ErroIA`.
    """

    def redigir(self, sistema: str, fatos: str, max_tokens: int) -> str: ...

    def esta_online(self) -> bool: ...
