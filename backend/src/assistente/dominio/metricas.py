"""Resumo mensal deterministico (RF-08). Todos os valores em centavos inteiros.

Convencoes:
- `saidas`: soma liquida das categorias `saida` (debitos somam, creditos/estornos
  abatem) + debitos sem categoria. Positivo = dinheiro que saiu.
- `entradas`: soma liquida das categorias `entrada` (creditos somam, debitos abatem)
  + creditos sem categoria. Positivo = dinheiro que entrou.
- `neutras`: soma com sinal do extrato (creditos - debitos) das categorias `neutra`;
  fica fora de entradas/saidas.
- `saldo_mes = entradas - saidas`; `no_vermelho = saidas > entradas`.
- `por_categoria[].total_centavos`: liquido na orientacao do tipo (saida: positivo =
  gasto; entrada: positivo = recebido; neutra: com sinal do extrato).
- `por_categoria[].percentual`: `Decimal` com 2 casas (meio-par) sobre `saidas`
  (categorias saida) ou `entradas` (categorias entrada); `None` para neutras ou
  quando o total de referencia nao e positivo.

Os valores de `saldos_informados` dependem do banco e sao montados pela camada
de aplicacao.
"""

import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from decimal import ROUND_HALF_EVEN, Decimal

from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.transacao import Sinal, Transacao

__all__ = ["ResumoCategoria", "ResumoMensal", "ResumoSemCategoria", "calcular_resumo"]

_MES = re.compile(r"^(?P<ano>\d{4})-(?P<mes>0[1-9]|1[0-2])$", re.ASCII)
_ORDEM_TIPO = {TipoCategoria.SAIDA: 0, TipoCategoria.ENTRADA: 1, TipoCategoria.NEUTRA: 2}
_CENTESIMO = Decimal("0.01")


@dataclass(frozen=True, slots=True)
class ResumoCategoria:
    categoria_id: int
    nome: str
    tipo: TipoCategoria
    total_centavos: int
    percentual: Decimal | None
    quantidade: int


@dataclass(frozen=True, slots=True)
class ResumoSemCategoria:
    quantidade: int
    saidas: int
    entradas: int


@dataclass(frozen=True, slots=True)
class ResumoMensal:
    mes: str
    entradas: int
    saidas: int
    saldo_mes: int
    no_vermelho: bool
    neutras: int
    por_categoria: tuple[ResumoCategoria, ...]
    sem_categoria: ResumoSemCategoria
    possiveis_duplicatas: int


def _validar_mes(mes: str) -> tuple[int, int]:
    m = _MES.match(mes) if isinstance(mes, str) else None
    if m is None or int(m["ano"]) < 1:
        raise ValueError("mes deve estar no formato AAAA-MM")
    return int(m["ano"]), int(m["mes"])


def _percentual(parte: int, total: int) -> Decimal | None:
    if total <= 0:
        return None
    return (Decimal(parte) * 100 / Decimal(total)).quantize(_CENTESIMO, ROUND_HALF_EVEN)


def calcular_resumo(
    transacoes: Iterable[Transacao],
    categorias_por_id: Mapping[int, Categoria],
    mes: str,
) -> ResumoMensal:
    """Calcula o resumo do `mes` (`AAAA-MM`); transacoes de outros meses sao ignoradas."""
    ano, numero_mes = _validar_mes(mes)

    totais: dict[int, int] = {}
    quantidades: dict[int, int] = {}
    saidas = entradas = neutras = 0
    sem_qtd = sem_saidas = sem_entradas = 0
    duplicatas = 0

    for t in transacoes:
        if (t.data.year, t.data.month) != (ano, numero_mes):
            continue
        if t.possivel_duplicata:
            duplicatas += 1

        if t.categoria_id is None:
            sem_qtd += 1
            if t.sinal is Sinal.DEBITO:
                sem_saidas -= t.valor_centavos
            else:
                sem_entradas += t.valor_centavos
            continue

        categoria = categorias_por_id.get(t.categoria_id)
        if categoria is None:
            raise ValueError(f"categoria_id desconhecido: {t.categoria_id}")

        if categoria.tipo is TipoCategoria.SAIDA:
            liquido = -t.valor_centavos
            saidas += liquido
        elif categoria.tipo is TipoCategoria.ENTRADA:
            liquido = t.valor_centavos
            entradas += liquido
        else:
            liquido = t.valor_centavos
            neutras += liquido
        totais[t.categoria_id] = totais.get(t.categoria_id, 0) + liquido
        quantidades[t.categoria_id] = quantidades.get(t.categoria_id, 0) + 1

    saidas += sem_saidas
    entradas += sem_entradas

    por_categoria = []
    for categoria_id, total in totais.items():
        categoria = categorias_por_id[categoria_id]
        if categoria.tipo is TipoCategoria.SAIDA:
            percentual = _percentual(total, saidas)
        elif categoria.tipo is TipoCategoria.ENTRADA:
            percentual = _percentual(total, entradas)
        else:
            percentual = None
        por_categoria.append(
            ResumoCategoria(
                categoria_id=categoria_id,
                nome=categoria.nome,
                tipo=categoria.tipo,
                total_centavos=total,
                percentual=percentual,
                quantidade=quantidades[categoria_id],
            )
        )
    por_categoria.sort(key=lambda r: (_ORDEM_TIPO[r.tipo], -r.total_centavos, r.categoria_id))

    return ResumoMensal(
        mes=mes,
        entradas=entradas,
        saidas=saidas,
        saldo_mes=entradas - saidas,
        no_vermelho=saidas > entradas,
        neutras=neutras,
        por_categoria=tuple(por_categoria),
        sem_categoria=ResumoSemCategoria(
            quantidade=sem_qtd, saidas=sem_saidas, entradas=sem_entradas
        ),
        possiveis_duplicatas=duplicatas,
    )
