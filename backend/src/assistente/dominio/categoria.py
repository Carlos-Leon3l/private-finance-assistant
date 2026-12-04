"""Categorias de transacoes e a semente padrao (RF-04)."""

from dataclasses import dataclass
from enum import StrEnum

from assistente.dominio.transacao import Sinal

__all__ = [
    "CATEGORIAS_PADRAO",
    "Categoria",
    "SementeCategoria",
    "TipoCategoria",
    "categoria_compativel",
]


class TipoCategoria(StrEnum):
    SAIDA = "saida"
    ENTRADA = "entrada"
    NEUTRA = "neutra"


@dataclass(frozen=True, slots=True)
class Categoria:
    id: int | None
    nome: str
    tipo: TipoCategoria
    padrao: bool = False
    ativa: bool = True
    protegida: bool = False
    investimento: bool = False


@dataclass(frozen=True, slots=True)
class SementeCategoria:
    nome: str
    tipo: TipoCategoria
    protegida: bool = False
    investimento: bool = False


_S = TipoCategoria.SAIDA
_E = TipoCategoria.ENTRADA
_N = TipoCategoria.NEUTRA

CATEGORIAS_PADRAO: tuple[SementeCategoria, ...] = (
    SementeCategoria("Mercado", _S),
    SementeCategoria("Restaurantes e Delivery", _S),
    SementeCategoria("Transporte", _S),
    SementeCategoria("Moradia", _S),
    SementeCategoria("Contas da Casa", _S),
    SementeCategoria("Saúde", _S),
    SementeCategoria("Educação", _S),
    SementeCategoria("Lazer", _S),
    SementeCategoria("Assinaturas", _S),
    SementeCategoria("Compras", _S),
    SementeCategoria("Impostos e Taxas", _S),
    SementeCategoria("Fatura do Cartão", _S),
    SementeCategoria("Outros", _S, protegida=True),
    SementeCategoria("Salário e Renda", _E),
    SementeCategoria("Outras Entradas", _E, protegida=True),
    SementeCategoria("Transferências entre Contas", _N),
    SementeCategoria("Investimentos", _N, investimento=True),
)

_TIPO_DO_SINAL = {Sinal.DEBITO: TipoCategoria.SAIDA, Sinal.CREDITO: TipoCategoria.ENTRADA}


def categoria_compativel(categoria: Categoria, sinal: Sinal) -> bool:
    """Categoria do mesmo tipo do sinal (debito->saida, credito->entrada) ou neutra (RF-05.2).

    Considera apenas o tipo; quem chama decide se exige `categoria.ativa`.
    """
    return categoria.tipo is TipoCategoria.NEUTRA or categoria.tipo is _TIPO_DO_SINAL[sinal]
