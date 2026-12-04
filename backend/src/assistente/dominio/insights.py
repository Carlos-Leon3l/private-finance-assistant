"""Insights deterministicos do Painel (RF-02). Puro: so stdlib e dominio.

Nenhum texto livre de insight: so `tipo` + numeros. `descricao` (recorrente) e `itens`
(maiores gastos) repetem descricoes que o app ja exibe nas transacoes; ficam fora do `repr`
e nunca devem ir para logs nem mensagens de erro (RNF-05).

Regras (centavos `int`; percentuais `Decimal` com 2 casas, meio-par):
- `categoria_acima_media` / `categoria_abaixo_media`: gasto da categoria no periodo contra a
  media (inteira, meio para cima) dos periodos anteriores COM lancamentos (ate 3); exige
  media > 0, diferenca >= `LIMITE_DIFERENCA_CENTAVOS` (R$ 50) e variacao >=
  `LIMITE_VARIACAO_PERCENTUAL` (20%).
- `maiores_gastos`: as `QUANTIDADE_MAIORES_GASTOS` (5) maiores saidas (valor desc, data desc,
  id desc).
- `recorrente`: mesma descricao normalizada (`normalizar_para_hash_v1`) com saida em >= 3 dos
  ultimos 4 meses; valor mensal (soma das saidas da descricao no mes) dentro de +-10% da mediana
  de todos os meses em que ocorre; conta so os meses dentro da faixa. O total mensal
  (`resumir_recorrentes`) soma esses valores (mediana) dos recorrentes detectados.
- `meta_estourada` (gasto > limite) / `meta_em_atencao` (gasto >= 80% do limite).
"""

from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_EVEN, Decimal
from enum import StrEnum
from statistics import median_low

from assistente.dominio.normalizacao import normalizar_para_hash_v1
from assistente.dominio.transacao import Transacao

__all__ = [
    "ATENCAO_PERCENTUAL",
    "JANELA_RECORRENTE_MESES",
    "LIMITE_DIFERENCA_CENTAVOS",
    "LIMITE_VARIACAO_PERCENTUAL",
    "MAX_RECORRENTES",
    "MIN_MESES_RECORRENTE",
    "QUANTIDADE_MAIORES_GASTOS",
    "TOLERANCIA_RECORRENTE_PERCENTUAL",
    "Insight",
    "ItemGasto",
    "ResumoRecorrentes",
    "OrcamentoAvaliado",
    "TipoInsight",
    "detectar_recorrentes",
    "insights_de_categorias",
    "insights_de_metas",
    "maiores_gastos",
    "resumir_recorrentes",
    "situacao_da_meta",
]

LIMITE_DIFERENCA_CENTAVOS = 5000
LIMITE_VARIACAO_PERCENTUAL = 20
QUANTIDADE_MAIORES_GASTOS = 5
JANELA_RECORRENTE_MESES = 4
MIN_MESES_RECORRENTE = 3
TOLERANCIA_RECORRENTE_PERCENTUAL = 10
ATENCAO_PERCENTUAL = 80
MAX_RECORRENTES = 10
_CENTESIMO = Decimal("0.01")


class TipoInsight(StrEnum):
    CATEGORIA_ACIMA_MEDIA = "categoria_acima_media"
    CATEGORIA_ABAIXO_MEDIA = "categoria_abaixo_media"
    MAIORES_GASTOS = "maiores_gastos"
    RECORRENTE = "recorrente"
    META_ESTOURADA = "meta_estourada"
    META_EM_ATENCAO = "meta_em_atencao"


@dataclass(frozen=True, slots=True)
class ItemGasto:
    transacao_id: int
    data: date
    descricao: str = field(repr=False)
    categoria_id: int | None
    valor_centavos: int = field(repr=False)


@dataclass(frozen=True, slots=True)
class Insight:
    tipo: TipoInsight
    categoria_id: int | None = None
    valor_centavos: int | None = field(default=None, repr=False)
    referencia_centavos: int | None = field(default=None, repr=False)
    variacao: Decimal | None = None
    transacao_ids: tuple[int, ...] = ()
    descricao: str | None = field(default=None, repr=False)
    itens: tuple[ItemGasto, ...] = field(default=(), repr=False)


@dataclass(frozen=True, slots=True)
class OrcamentoAvaliado:
    categoria_id: int
    limite_periodo: int
    gasto: int


@dataclass(frozen=True, slots=True)
class ResumoRecorrentes:
    """Quantos recorrentes foram detectados e quanto somam por mes (centavos inteiros)."""

    quantidade: int
    total_mensal_centavos: int


def resumir_recorrentes(insights: Iterable[Insight]) -> ResumoRecorrentes:
    """Soma o valor mensal dos insights `recorrente` (a conta de dinheiro fica no dominio)."""
    valores = [i.valor_centavos or 0 for i in insights if i.tipo is TipoInsight.RECORRENTE]
    return ResumoRecorrentes(len(valores), sum(valores))


def _percentual(parte: int, total: int) -> Decimal:
    return (Decimal(parte) * 100 / Decimal(total)).quantize(_CENTESIMO, ROUND_HALF_EVEN)


def situacao_da_meta(gasto: int, limite_periodo: int) -> str:
    """`ok` | `atencao` (>= 80%) | `estourou` (> 100%), em aritmetica inteira."""
    if gasto > limite_periodo:
        return "estourou"
    if limite_periodo > 0 and gasto * 100 >= ATENCAO_PERCENTUAL * limite_periodo:
        return "atencao"
    return "ok"


def insights_de_metas(orcamentos: Iterable[OrcamentoAvaliado]) -> list[Insight]:
    estouradas: list[Insight] = []
    atencao: list[Insight] = []
    for o in sorted(orcamentos, key=lambda x: x.categoria_id):
        situacao = situacao_da_meta(o.gasto, o.limite_periodo)
        if situacao == "ok":
            continue
        insight = Insight(
            tipo=(
                TipoInsight.META_ESTOURADA
                if situacao == "estourou"
                else TipoInsight.META_EM_ATENCAO
            ),
            categoria_id=o.categoria_id,
            valor_centavos=o.gasto,
            referencia_centavos=o.limite_periodo,
            variacao=_percentual(o.gasto, o.limite_periodo) if o.limite_periodo > 0 else None,
        )
        (estouradas if situacao == "estourou" else atencao).append(insight)
    return estouradas + atencao


def insights_de_categorias(
    gasto_atual: Mapping[int, int], gastos_anteriores: Sequence[Mapping[int, int]]
) -> list[Insight]:
    """Compara o gasto por categoria (saidas) com a media dos periodos anteriores com dados.

    `gastos_anteriores`: um mapa por periodo anterior que TEVE lancamentos (categoria sem
    gasto naquele periodo conta como 0). Vazio -> sem insights.
    """
    n = len(gastos_anteriores)
    if n == 0:
        return []
    acima: list[tuple[int, Insight]] = []
    abaixo: list[tuple[int, Insight]] = []
    for categoria_id in sorted(set(gasto_atual).union(*gastos_anteriores)):
        gasto = gasto_atual.get(categoria_id, 0)
        soma = sum(p.get(categoria_id, 0) for p in gastos_anteriores)
        if soma <= 0:
            continue
        media = (2 * soma + n) // (2 * n)  # media inteira, arredondada para cima no meio
        diferenca = gasto - media
        limite = LIMITE_VARIACAO_PERCENTUAL
        # |gasto - soma/n| / (soma/n) >= limite/100  <=>  |gasto*n - soma| * 100 >= limite * soma
        desvio = abs(gasto * n - soma) * 100
        if abs(diferenca) < LIMITE_DIFERENCA_CENTAVOS or desvio < limite * soma:
            continue
        insight = Insight(
            tipo=(
                TipoInsight.CATEGORIA_ACIMA_MEDIA
                if diferenca > 0
                else TipoInsight.CATEGORIA_ABAIXO_MEDIA
            ),
            categoria_id=categoria_id,
            valor_centavos=gasto,
            referencia_centavos=media,
            variacao=(Decimal(gasto * n - soma) * 100 / Decimal(soma)).quantize(
                _CENTESIMO, ROUND_HALF_EVEN
            ),
        )
        (acima if diferenca > 0 else abaixo).append((abs(diferenca), insight))
    acima.sort(key=lambda p: (-p[0], p[1].categoria_id or 0))
    abaixo.sort(key=lambda p: (-p[0], p[1].categoria_id or 0))
    return [i for _, i in acima] + [i for _, i in abaixo]


def maiores_gastos(
    saidas: Iterable[Transacao], quantidade: int = QUANTIDADE_MAIORES_GASTOS
) -> Insight | None:
    """As maiores saidas (debitos) por valor absoluto; `None` se nao houver nenhuma."""
    debitos = [t for t in saidas if t.valor_centavos < 0 and t.id is not None]
    debitos.sort(key=lambda t: (t.valor_centavos, -t.data.toordinal(), -(t.id or 0)))
    escolhidos = debitos[:quantidade]
    if not escolhidos:
        return None
    return Insight(
        tipo=TipoInsight.MAIORES_GASTOS,
        itens=tuple(
            ItemGasto(
                transacao_id=t.id or 0,
                data=t.data,
                descricao=t.descricao,
                categoria_id=t.categoria_id,
                valor_centavos=-t.valor_centavos,
            )
            for t in escolhidos
        ),
    )


def _indice_mes(d: date) -> int:
    return d.year * 12 + d.month - 1


def detectar_recorrentes(saidas: Iterable[Transacao], fim: date) -> list[Insight]:
    """Saidas recorrentes nos `JANELA_RECORRENTE_MESES` meses que terminam no mes de `fim`.

    `saidas` deve ser so debitos de gasto (o chamador filtra categorias neutras/entrada).
    Lancamentos depois de `fim` ou antes da janela sao ignorados.
    """
    ultimo = _indice_mes(fim)
    primeiro = ultimo - JANELA_RECORRENTE_MESES + 1
    grupos: dict[str, dict[int, list[Transacao]]] = {}
    for t in saidas:
        if t.valor_centavos >= 0 or t.id is None or t.data > fim:
            continue
        mes = _indice_mes(t.data)
        if mes < primeiro:
            continue
        chave = normalizar_para_hash_v1(t.descricao)
        if not chave:
            continue
        grupos.setdefault(chave, {}).setdefault(mes, []).append(t)

    achados: list[tuple[int, str, Insight]] = []
    for chave, por_mes in grupos.items():
        if len(por_mes) < MIN_MESES_RECORRENTE:
            continue
        valores = {m: -sum(t.valor_centavos for t in ts) for m, ts in por_mes.items()}
        mediana = median_low(sorted(valores.values()))
        if mediana <= 0:
            continue
        dentro = [
            m
            for m, v in valores.items()
            if abs(v - mediana) * 100 <= TOLERANCIA_RECORRENTE_PERCENTUAL * mediana
        ]
        if len(dentro) < MIN_MESES_RECORRENTE:
            continue
        recentes = [t for m in sorted(dentro) for t in por_mes[m]]
        mais_recente = max(recentes, key=lambda t: (t.data, t.id or 0))
        achados.append(
            (
                mediana,
                chave,
                Insight(
                    tipo=TipoInsight.RECORRENTE,
                    categoria_id=mais_recente.categoria_id,
                    valor_centavos=mediana,
                    transacao_ids=tuple(sorted(t.id or 0 for t in recentes)),
                    descricao=mais_recente.descricao,
                    itens=(),
                ),
            )
        )
    achados.sort(key=lambda a: (-a[0], a[1]))
    return [i for _, _, i in achados[:MAX_RECORRENTES]]
