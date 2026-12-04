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

__all__ = [
    "AgregadoMes",
    "ResumoCategoria",
    "ResumoMensal",
    "ResumoSemCategoria",
    "TotaisMes",
    "calcular_resumo",
    "calcular_totais",
    "parcela_do_lancamento",
    "percentual_de",
]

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


@dataclass(frozen=True, slots=True)
class AgregadoMes:
    """Soma (com o sinal do extrato) dos lancamentos de um mes com a mesma categoria e sinal.

    `sinal` segue `Transacao.sinal` (valor zero conta como credito).
    """

    categoria_id: int | None
    sinal: Sinal
    soma_centavos: int
    quantidade: int


@dataclass(frozen=True, slots=True)
class TotaisMes:
    entradas: int
    saidas: int
    saldo_mes: int
    no_vermelho: bool
    neutras: int


def _parcela(tipo: TipoCategoria | None, sinal: Sinal, valor: int) -> tuple[int, int, int]:
    """(entradas, saidas, neutras) que `valor` (com sinal do extrato) soma ao mes.

    Regra unica usada por `calcular_resumo` e `calcular_totais`. E linear em `valor`
    dentro do mesmo (tipo, sinal), por isso vale tambem para somas agregadas.
    """
    if tipo is None:  # sem categoria: decide pelo sinal
        return (0, -valor, 0) if sinal is Sinal.DEBITO else (valor, 0, 0)
    if tipo is TipoCategoria.SAIDA:
        return 0, -valor, 0
    if tipo is TipoCategoria.ENTRADA:
        return valor, 0, 0
    return 0, 0, valor


parcela_do_lancamento = _parcela  # API publica para dominio/analise.py


def _tipo_de(categorias_por_id: Mapping[int, Categoria], categoria_id: int) -> TipoCategoria:
    categoria = categorias_por_id.get(categoria_id)
    if categoria is None:
        raise ValueError(f"categoria_id desconhecido: {categoria_id}")
    return categoria.tipo


def calcular_totais(
    agregados: Iterable[AgregadoMes], categorias_por_id: Mapping[int, Categoria]
) -> TotaisMes:
    """Entradas/saidas/neutras de UM mes a partir de somas por (categoria, sinal).

    Mesmo resultado que os campos homonimos de `calcular_resumo` para as mesmas transacoes.
    """
    entradas = saidas = neutras = 0
    for a in agregados:
        tipo = None if a.categoria_id is None else _tipo_de(categorias_por_id, a.categoria_id)
        e, s, n = _parcela(tipo, a.sinal, a.soma_centavos)
        entradas += e
        saidas += s
        neutras += n
    return TotaisMes(
        entradas=entradas,
        saidas=saidas,
        saldo_mes=entradas - saidas,
        no_vermelho=saidas > entradas,
        neutras=neutras,
    )


def _validar_mes(mes: str) -> tuple[int, int]:
    m = _MES.match(mes) if isinstance(mes, str) else None
    if m is None or int(m["ano"]) < 1:
        raise ValueError("mes deve estar no formato AAAA-MM")
    return int(m["ano"]), int(m["mes"])


def _percentual(parte: int, total: int) -> Decimal | None:
    if total <= 0:
        return None
    return (Decimal(parte) * 100 / Decimal(total)).quantize(_CENTESIMO, ROUND_HALF_EVEN)


percentual_de = _percentual  # API publica para dominio/analise.py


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
            e, s, _ = _parcela(None, t.sinal, t.valor_centavos)
            sem_entradas += e
            sem_saidas += s
            continue

        tipo = _tipo_de(categorias_por_id, t.categoria_id)
        e, s, n = _parcela(tipo, t.sinal, t.valor_centavos)
        entradas += e
        saidas += s
        neutras += n
        liquido = e + s + n  # so uma parcela e nao nula: a da orientacao do tipo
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
