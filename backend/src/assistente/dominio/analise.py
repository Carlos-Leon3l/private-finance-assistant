"""Cubo de analise por periodo (RF-01, RF-04, RF-07). Puro: so stdlib e dominio.

Regras (centavos `int`; nada de `float`):
- O periodo e um intervalo de DATAS inclusivo (`de`..`ate`, no maximo `MAX_DIAS` dias);
  os lancamentos sao filtrados por data e agrupados por MES (`AAAA-MM`).
- Entradas/saidas/neutras seguem EXATAMENTE `metricas.parcela_do_lancamento` (a mesma regra de
  `/resumo` e `/meses`): neutras fora de entradas/saidas; sem categoria entra pelo sinal.
- `parcial` (mes): o intervalo corta o mes OU o mes tem lancamentos e eles nao vao do dia 1 ao
  ultimo dia (mesma regra de periodo parcial de `/meses`). `sem_extrato`: mes sem lancamento.
- Investido: categorias com `investimento=True`; `aplicado` = debitos (valor absoluto),
  `resgatado` = creditos, `liquido = aplicado - resgatado`. Nao altera entradas/saidas/saldo.
- Meta do periodo (`limite_periodo`): soma, mes a mes, de `limite * dias_cobertos / dias_do_mes`
  em fracao exata e arredondada UMA vez (meio-par) para centavos inteiros.
- `restante_centavos` (meta): `limite_periodo - gasto`; negativo quando a meta foi ultrapassada.
- Periodo anterior (`Periodo.anterior`): periodo de meses cheios desloca por meses inteiros;
  senao, desloca pelo mesmo numero de dias.
"""

import calendar
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from fractions import Fraction

from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.insights import situacao_da_meta
from assistente.dominio.metricas import (
    AgregadoMes,
    parcela_do_lancamento,
    percentual_de,
)
from assistente.dominio.orcamento import Orcamento
from assistente.dominio.transacao import Sinal

__all__ = [
    "MAX_DIAS",
    "CategoriaAnalise",
    "CelulaAnalise",
    "CuboAnalise",
    "DadosMes",
    "InvestidoAnalise",
    "MesAnalise",
    "OrcamentoAnalise",
    "Periodo",
    "PeriodoInvalido",
    "SemCategoriaAnalise",
    "TotaisAnalise",
    "calcular_cubo",
    "calcular_totais_periodo",
    "gasto_por_categoria",
    "limite_do_periodo",
]

MAX_DIAS = 731  # ~24 meses


class PeriodoInvalido(ValueError):
    """Periodo invertido, grande demais ou fora do calendario (mensagem sem dados)."""


def _somar_meses(d: date, n: int) -> date:
    indice = d.year * 12 + d.month - 1 + n
    ano, mes = divmod(indice, 12)
    if not 1 <= ano <= 9999:
        raise OverflowError("fora do calendario")
    return date(ano, mes + 1, min(d.day, calendar.monthrange(ano, mes + 1)[1]))


def _ultimo_dia(d: date) -> date:
    return date(d.year, d.month, calendar.monthrange(d.year, d.month)[1])


@dataclass(frozen=True, slots=True)
class Periodo:
    de: date
    ate: date

    def __post_init__(self) -> None:
        if type(self.de) is not date or type(self.ate) is not date:
            raise PeriodoInvalido("de e ate devem ser datas")
        if self.ate < self.de:
            raise PeriodoInvalido("ate nao pode ser anterior a de")
        if self.dias > MAX_DIAS:
            raise PeriodoInvalido("periodo maximo de 24 meses")

    @property
    def dias(self) -> int:
        return (self.ate - self.de).days + 1

    @property
    def meses_cheios(self) -> bool:
        return self.de.day == 1 and self.ate == _ultimo_dia(self.ate)

    @property
    def quantidade_meses_cheios(self) -> int:
        return (self.ate.year - self.de.year) * 12 + self.ate.month - self.de.month + 1

    def meses(self) -> list[str]:
        """Todos os meses `AAAA-MM` tocados pelo periodo, em ordem."""
        resultado = []
        ano, mes = self.de.year, self.de.month
        while (ano, mes) <= (self.ate.year, self.ate.month):
            resultado.append(f"{ano:04d}-{mes:02d}")
            ano, mes = (ano + 1, 1) if mes == 12 else (ano, mes + 1)
        return resultado

    def anterior(self, n: int = 1) -> "Periodo | None":
        """O `n`-esimo periodo anterior de mesmo tamanho; `None` se sair do calendario."""
        try:
            if self.meses_cheios:
                k = self.quantidade_meses_cheios
                inicio = _somar_meses(self.de, -n * k)
                fim = _ultimo_dia(_somar_meses(self.de, -(n - 1) * k - 1))
                return Periodo(inicio, fim)
            passo = timedelta(days=self.dias)
            return Periodo(self.de - n * passo, self.ate - n * passo)
        except (OverflowError, ValueError):
            return None


@dataclass(frozen=True, slots=True)
class DadosMes:
    """Somas de um mes (dentro do periodo) por (categoria, sinal); sem linhas individuais."""

    mes: str
    quantidade: int
    primeira_data: date
    ultima_data: date
    agregados: tuple[AgregadoMes, ...] = field(repr=False)


@dataclass(frozen=True, slots=True)
class InvestidoAnalise:
    aplicado: int
    resgatado: int
    liquido: int


@dataclass(frozen=True, slots=True)
class TotaisAnalise:
    entradas: int
    saidas: int
    saldo: int
    investido: InvestidoAnalise


@dataclass(frozen=True, slots=True)
class MesAnalise:
    mes: str
    entradas: int
    saidas: int
    saldo: int
    neutras: int
    investido_liquido: int
    quantidade: int
    parcial: bool
    sem_extrato: bool


@dataclass(frozen=True, slots=True)
class CategoriaAnalise:
    categoria_id: int
    nome: str
    tipo: TipoCategoria
    total_centavos: int
    percentual: Decimal | None
    quantidade: int


@dataclass(frozen=True, slots=True)
class CelulaAnalise:
    """Total (na orientacao do tipo, como `/resumo`) de um mes numa categoria.

    `categoria_id=None` (sem categoria) separa-se em `tipo` saida (debitos) e entrada (creditos).
    """

    mes: str
    categoria_id: int | None
    tipo: TipoCategoria
    total_centavos: int
    quantidade: int


@dataclass(frozen=True, slots=True)
class SemCategoriaAnalise:
    quantidade: int
    saidas: int
    entradas: int


@dataclass(frozen=True, slots=True)
class OrcamentoAnalise:
    categoria_id: int
    limite_periodo: int
    gasto: int
    restante_centavos: int
    percentual: Decimal | None
    situacao: str


@dataclass(frozen=True, slots=True)
class CuboAnalise:
    meses: tuple[MesAnalise, ...]
    categorias: tuple[CategoriaAnalise, ...]
    celulas: tuple[CelulaAnalise, ...]
    sem_categoria: SemCategoriaAnalise
    totais: TotaisAnalise
    orcamentos: tuple[OrcamentoAnalise, ...]
    quantidade: int


_ORDEM_TIPO = {TipoCategoria.SAIDA: 0, TipoCategoria.ENTRADA: 1, TipoCategoria.NEUTRA: 2}


def _tipo(categorias: Mapping[int, Categoria], categoria_id: int | None, sinal: Sinal):
    if categoria_id is None:
        return TipoCategoria.SAIDA if sinal is Sinal.DEBITO else TipoCategoria.ENTRADA
    categoria = categorias.get(categoria_id)
    if categoria is None:
        raise ValueError(f"categoria_id desconhecido: {categoria_id}")
    return categoria.tipo


def _investido(
    agregados: Iterable[AgregadoMes], categorias: Mapping[int, Categoria]
) -> InvestidoAnalise:
    aplicado = resgatado = 0
    for a in agregados:
        if a.categoria_id is None or not categorias[a.categoria_id].investimento:
            continue
        if a.sinal is Sinal.DEBITO:
            aplicado += -a.soma_centavos
        else:
            resgatado += a.soma_centavos
    return InvestidoAnalise(aplicado, resgatado, aplicado - resgatado)


def calcular_totais_periodo(
    agregados: Iterable[AgregadoMes], categorias: Mapping[int, Categoria]
) -> TotaisAnalise:
    """Totais de um periodo inteiro (as parcelas sao lineares: vale somar agregados)."""
    itens = list(agregados)
    entradas = saidas = 0
    for a in itens:
        e, s, _ = parcela_do_lancamento(
            None if a.categoria_id is None else _tipo(categorias, a.categoria_id, a.sinal),
            a.sinal,
            a.soma_centavos,
        )
        entradas += e
        saidas += s
    return TotaisAnalise(entradas, saidas, entradas - saidas, _investido(itens, categorias))


def gasto_por_categoria(
    agregados: Iterable[AgregadoMes], categorias: Mapping[int, Categoria]
) -> dict[int, int]:
    """Gasto liquido (positivo = gasto) por categoria `saida`; so categorias com lancamento."""
    gastos: dict[int, int] = {}
    for a in agregados:
        if a.categoria_id is None or categorias[a.categoria_id].tipo is not TipoCategoria.SAIDA:
            continue
        gastos[a.categoria_id] = gastos.get(a.categoria_id, 0) - a.soma_centavos
    return gastos


def limite_do_periodo(limite_mensal: int, periodo: Periodo) -> int:
    """Meta proporcional aos dias cobertos de cada mes, arredondada uma vez (meio-par)."""
    total = Fraction(0)
    for rotulo in periodo.meses():
        ano, mes = int(rotulo[:4]), int(rotulo[5:7])
        dias_mes = calendar.monthrange(ano, mes)[1]
        inicio = max(periodo.de, date(ano, mes, 1))
        fim = min(periodo.ate, date(ano, mes, dias_mes))
        total += Fraction(limite_mensal * ((fim - inicio).days + 1), dias_mes)
    return round(total)


def calcular_cubo(
    periodo: Periodo,
    dados: Sequence[DadosMes],
    categorias: Mapping[int, Categoria],
    orcamentos: Iterable[Orcamento],
) -> CuboAnalise:
    por_mes = {d.mes: d for d in dados}
    meses: list[MesAnalise] = []
    celulas: dict[tuple[str, int | None, TipoCategoria], list[int]] = {}
    por_categoria: dict[int, list[int]] = {}
    sem_qtd = sem_saidas = sem_entradas = 0
    todos: list[AgregadoMes] = []

    for rotulo in periodo.meses():
        ano, numero = int(rotulo[:4]), int(rotulo[5:7])
        primeiro_dia = date(ano, numero, 1)
        ultimo_dia = _ultimo_dia(primeiro_dia)
        cortado = periodo.de > primeiro_dia or periodo.ate < ultimo_dia
        d = por_mes.get(rotulo)
        if d is None:
            meses.append(MesAnalise(rotulo, 0, 0, 0, 0, 0, 0, cortado, True))
            continue
        entradas = saidas = neutras = 0
        for a in d.agregados:
            tipo = _tipo(categorias, a.categoria_id, a.sinal)
            e, s, n = parcela_do_lancamento(
                None if a.categoria_id is None else tipo, a.sinal, a.soma_centavos
            )
            entradas += e
            saidas += s
            neutras += n
            liquido = e + s + n
            celula = celulas.setdefault((rotulo, a.categoria_id, tipo), [0, 0])
            celula[0] += liquido
            celula[1] += a.quantidade
            if a.categoria_id is None:
                sem_qtd += a.quantidade
                sem_saidas += s
                sem_entradas += e
            else:
                acumulado = por_categoria.setdefault(a.categoria_id, [0, 0])
                acumulado[0] += liquido
                acumulado[1] += a.quantidade
        todos.extend(d.agregados)
        parcial = cortado or d.primeira_data > primeiro_dia or d.ultima_data < ultimo_dia
        meses.append(
            MesAnalise(
                mes=rotulo,
                entradas=entradas,
                saidas=saidas,
                saldo=entradas - saidas,
                neutras=neutras,
                investido_liquido=_investido(d.agregados, categorias).liquido,
                quantidade=d.quantidade,
                parcial=parcial,
                sem_extrato=False,
            )
        )

    totais = calcular_totais_periodo(todos, categorias)
    lista_categorias = []
    for categoria_id, (total, quantidade) in por_categoria.items():
        categoria = categorias[categoria_id]
        if categoria.tipo is TipoCategoria.SAIDA:
            percentual = percentual_de(total, totais.saidas)
        elif categoria.tipo is TipoCategoria.ENTRADA:
            percentual = percentual_de(total, totais.entradas)
        else:
            percentual = None
        lista_categorias.append(
            CategoriaAnalise(
                categoria_id, categoria.nome, categoria.tipo, total, percentual, quantidade
            )
        )
    lista_categorias.sort(key=lambda c: (_ORDEM_TIPO[c.tipo], -c.total_centavos, c.categoria_id))

    lista_celulas = [
        CelulaAnalise(mes, categoria_id, tipo, total, quantidade)
        for (mes, categoria_id, tipo), (total, quantidade) in celulas.items()
        if quantidade > 0
    ]
    lista_celulas.sort(
        key=lambda c: (c.mes, c.categoria_id is not None, c.categoria_id or 0, c.tipo)
    )

    gastos = gasto_por_categoria(todos, categorias)
    lista_orcamentos = []
    for o in sorted(orcamentos, key=lambda x: x.categoria_id):
        limite = limite_do_periodo(o.limite_centavos, periodo)
        gasto = gastos.get(o.categoria_id, 0)
        lista_orcamentos.append(
            OrcamentoAnalise(
                categoria_id=o.categoria_id,
                limite_periodo=limite,
                gasto=gasto,
                restante_centavos=limite - gasto,
                percentual=percentual_de(gasto, limite) if limite > 0 and gasto >= 0 else None,
                situacao=situacao_da_meta(gasto, limite),
            )
        )

    return CuboAnalise(
        meses=tuple(meses),
        categorias=tuple(lista_categorias),
        celulas=tuple(lista_celulas),
        sem_categoria=SemCategoriaAnalise(sem_qtd, sem_saidas, sem_entradas),
        totais=totais,
        orcamentos=tuple(lista_orcamentos),
        quantidade=sum(m.quantidade for m in meses),
    )
