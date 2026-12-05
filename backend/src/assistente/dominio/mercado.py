"""Dominio de mercado (RF-01): calculos deterministicos sobre series de inteiros.

Escalas (nunca ponto flutuante):
- precos/valores em `valor_e4` = valor x 10^4 (5,4321 -> `54321`);
- taxas e variacoes em `taxa_e4` = pontos percentuais x 10^4 (15,00% -> `150000`).

Entradas vem de TEXTO (`"5.4321"`) convertido com `Decimal`, arredondado com
`ROUND_HALF_EVEN`. Coletores devem ler JSON com `parse_float=Decimal` (ou repassar
o texto) para nunca passar por ponto flutuante.

Lacunas (feriado, `null` do Yahoo) sao pontos com `valor_e4=None`: sao PULADAS e
nunca viram zero. Calculos sem base suficiente devolvem `None` ("sem dados").
"""

import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_EVEN, Context, Decimal, InvalidOperation, localcontext
from enum import StrEnum
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

__all__ = [
    "CEM_E4",
    "DIAS_UTEIS_ANO",
    "ESCALA",
    "INDICADORES_BCB",
    "LIMITE_ATIVOS",
    "RETENCAO_COTACOES_ANOS",
    "RETENCAO_NOTICIAS_DIAS",
    "TAMANHO_MAXIMO_URL",
    "Grandeza",
    "Indicador",
    "LinkInvalido",
    "OrigemBriefing",
    "Periodicidade",
    "Ponto",
    "SituacaoAtivo",
    "TickerInvalido",
    "TipoAtivo",
    "ValorMercadoInvalido",
    "anos_antes",
    "base_100",
    "cdi_acumulado_12m",
    "cdi_base_100",
    "drawdown_maximo",
    "ipca_12m",
    "limpar_serie",
    "normalizar_link",
    "para_e4",
    "serie_bcb",
    "serie_yahoo",
    "validar_ticker",
    "variacao_12m",
    "variacao_e4",
    "variacao_no_dia",
]

ESCALA = 10_000
CEM_E4 = 100 * ESCALA  # 100,0000 em valor_e4 (base 100)
DIAS_UTEIS_ANO = 252
LIMITE_ATIVOS = 30
RETENCAO_NOTICIAS_DIAS = 30
RETENCAO_COTACOES_ANOS = 5
TAMANHO_MAXIMO_URL = 500

_TICKER = re.compile(r"^[A-Z0-9.^=\-]{1,15}$", re.ASCII)
_NUMERO = re.compile(r"^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$", re.ASCII)
# Precisao folgada para produtos de ate ~260 fatores; o arredondamento final e o unico.
_CONTEXTO = Context(prec=60, rounding=ROUND_HALF_EVEN)
_UNIDADE = Decimal(1)


class ValorMercadoInvalido(ValueError):
    """Texto que nao representa um numero finito. A mensagem nunca traz o valor."""


class TickerInvalido(ValueError):
    """Ticker fora de `^[A-Z0-9.^=\\-]{1,15}$`. A mensagem nunca traz o valor."""


class LinkInvalido(ValueError):
    """Link que nao e http(s) com host. A mensagem nunca traz o valor."""


class TipoAtivo(StrEnum):
    INDICE = "indice"
    ACAO = "acao"
    FII = "fii"
    ETF = "etf"
    MOEDA = "moeda"
    COMMODITY = "commodity"


class SituacaoAtivo(StrEnum):
    OK = "ok"
    INDISPONIVEL = "indisponivel"  # fonte falhou; mostra o ultimo valor e a data
    NAO_ENCONTRADO = "nao_encontrado"  # ticker inexistente; sem nova tentativa ate editar


class OrigemBriefing(StrEnum):
    IA = "ia"
    DETERMINISTICO = "deterministico"


class Periodicidade(StrEnum):
    DIARIA = "diaria"
    MENSAL = "mensal"


class Grandeza(StrEnum):
    """O que a serie mede: `taxa` em taxa_e4 (% x 10^4) ou `valor` em valor_e4 (x 10^4)."""

    TAXA = "taxa"
    VALOR = "valor"


@dataclass(frozen=True, slots=True)
class Indicador:
    """Serie fixa do BCB SGS (nao fica em `ativos_acompanhados`).

    `grandeza=TAXA`: pontos em taxa_e4 (Selic, CDI, IPCA); `VALOR`: em valor_e4 (PTAX,
    R$ por US$). A conversao do texto e a mesma (`para_e4`); muda so o significado.
    """

    codigo: str
    nome: str
    sgs: int
    periodicidade: Periodicidade
    grandeza: Grandeza = Grandeza.TAXA

    @property
    def serie(self) -> str:
        return serie_bcb(self.sgs)


# CDI: SGS 4389 (anualizada base 252), que e a entrada de `cdi_acumulado_12m`.
# PTAX: SGS 1 (venda, R$ por US$), um VALOR (valor_e4), nao uma taxa.
INDICADORES_BCB: tuple[Indicador, ...] = (
    Indicador("selic", "Selic meta", 432, Periodicidade.DIARIA),
    Indicador("cdi", "CDI", 4389, Periodicidade.DIARIA),
    Indicador("ipca", "IPCA", 433, Periodicidade.MENSAL),
    Indicador("ptax", "Dolar PTAX", 1, Periodicidade.DIARIA, Grandeza.VALOR),
)


@dataclass(frozen=True, slots=True)
class Ponto:
    """Observacao de uma serie. `valor_e4=None` e lacuna (pulada nos calculos)."""

    data: date
    valor_e4: int | None


# ------------------------------------------------------------------ conversoes


def serie_bcb(codigo: int) -> str:
    if not isinstance(codigo, int) or isinstance(codigo, bool) or codigo <= 0:
        raise ValueError("codigo SGS deve ser int positivo")
    return f"bcb:{codigo}"


def serie_yahoo(ticker: str) -> str:
    return f"yahoo:{validar_ticker(ticker)}"


def _decimal(valor: object) -> Decimal:
    if isinstance(valor, bool):
        raise ValorMercadoInvalido("valor booleano nao e numero")
    if isinstance(valor, Decimal):
        numero = valor
    elif isinstance(valor, int):
        numero = Decimal(valor)
    else:
        texto = str(valor).strip()
        if not _NUMERO.match(texto):
            raise ValorMercadoInvalido("valor de mercado nao numerico")
        try:
            numero = Decimal(texto)
        except InvalidOperation as erro:  # pragma: no cover - o regex ja filtra
            raise ValorMercadoInvalido("valor de mercado nao numerico") from erro
    if not numero.is_finite():
        raise ValorMercadoInvalido("valor de mercado nao finito")
    return numero


def _inteiro(valor: Decimal) -> int:
    return int(valor.quantize(_UNIDADE, rounding=ROUND_HALF_EVEN))


def para_e4(valor: object) -> int:
    """Converte texto/int/Decimal para a escala 10^-4 (`"5.4321"` -> `54321`).

    Mais de 4 casas sao arredondadas com `ROUND_HALF_EVEN` (`"0.00005"` -> `0`).
    """
    with localcontext(_CONTEXTO):
        return _inteiro(_decimal(valor) * ESCALA)


def anos_antes(dia: date, anos: int) -> date:
    """Mesma data `anos` anos antes (29/02 vira 28/02)."""
    try:
        return dia.replace(year=dia.year - anos)
    except ValueError:
        return dia.replace(year=dia.year - anos, day=28)


# ------------------------------------------------------------------ series


def _pares(pontos: Iterable[Ponto]) -> list[tuple[date, int]]:
    """(data, valor) sem lacunas, em ordem de data, um por data (o ultimo informado)."""
    por_data: dict[date, int] = {}
    for p in pontos:
        if p.valor_e4 is None:
            continue
        if not isinstance(p.valor_e4, int) or isinstance(p.valor_e4, bool):
            raise TypeError("valor_e4 deve ser int")
        por_data[p.data] = p.valor_e4
    return sorted(por_data.items())


def limpar_serie(pontos: Iterable[Ponto]) -> list[Ponto]:
    """Remove lacunas, ordena por data e mantem um ponto por data (o ultimo informado)."""
    return [Ponto(d, v) for d, v in _pares(pontos)]


def variacao_e4(inicial_e4: int, final_e4: int) -> int | None:
    """Variacao percentual de `inicial` para `final` em taxa_e4; `None` se inicial <= 0."""
    if inicial_e4 <= 0:
        return None
    with localcontext(_CONTEXTO):
        return _inteiro(Decimal(final_e4 - inicial_e4) * 100 * ESCALA / Decimal(inicial_e4))


def variacao_no_dia(pontos: Iterable[Ponto]) -> int | None:
    """Ultimo ponto contra o pregao anterior (lacunas puladas)."""
    serie = _pares(pontos)
    if len(serie) < 2:
        return None
    return variacao_e4(serie[-2][1], serie[-1][1])


def variacao_12m(pontos: Iterable[Ponto]) -> int | None:
    """Ultimo ponto contra o ultimo ponto em ou antes da mesma data um ano antes."""
    serie = _pares(pontos)
    if len(serie) < 2:
        return None
    ultima_data, ultimo = serie[-1]
    alvo = anos_antes(ultima_data, 1)
    anteriores = [v for d, v in serie if d <= alvo]
    if not anteriores:
        return None
    return variacao_e4(anteriores[-1], ultimo)


def base_100(pontos: Iterable[Ponto], inicio: date | None = None) -> list[Ponto]:
    """Reescala a serie para 100 (`CEM_E4`) no primeiro ponto em ou depois de `inicio`.

    Lista vazia = "sem dados" (menos de 2 pontos ou base <= 0).
    """
    serie = [(d, v) for d, v in _pares(pontos) if inicio is None or d >= inicio]
    if len(serie) < 2 or serie[0][1] <= 0:
        return []
    base = Decimal(serie[0][1])
    with localcontext(_CONTEXTO):
        return [Ponto(d, _inteiro(Decimal(v) * CEM_E4 / base)) for d, v in serie]


def _acumulado(fatores: Iterable[Decimal]) -> int:
    """(produto dos fatores - 1) em taxa_e4. Chamar dentro de `localcontext(_CONTEXTO)`."""
    produto = Decimal(1)
    for f in fatores:
        produto *= f
    return _inteiro((produto - 1) * 100 * ESCALA)


def _fator(taxa_e4: int) -> Decimal:
    return 1 + Decimal(taxa_e4) / (100 * ESCALA)


def _fatores_diarios() -> Callable[[int], Decimal]:
    """`(1 + taxa_aa)^(1/252)` memorizado por taxa (o CDI repete a taxa por semanas).

    Mesmo valor que calcular a potencia a cada dia: so evita repetir a conta cara.
    Chamar e usar dentro de `localcontext(_CONTEXTO)`.
    """
    expoente = Decimal(1) / DIAS_UTEIS_ANO
    cache: dict[int, Decimal] = {}

    def diario(taxa_e4: int) -> Decimal:
        fator = cache.get(taxa_e4)
        if fator is None:
            fator = cache[taxa_e4] = _fator(taxa_e4) ** expoente
        return fator

    return diario


def _mes_seguinte(mes: tuple[int, int]) -> tuple[int, int]:
    ano, numero = mes
    return (ano + 1, 1) if numero == 12 else (ano, numero + 1)


def ipca_12m(mensais: Iterable[Ponto]) -> int | None:
    """IPCA acumulado nos 12 ultimos meses publicados (produto dos fatores mensais).

    Cada ponto e a variacao mensal em taxa_e4 (0,56% -> `5600`), um por mes. Mes ainda
    nao publicado (lacuna) e pulado: a referencia passa a ser o mes anterior. Se os 12
    ultimos meses publicados nao forem consecutivos, devolve `None` (nunca preenche zero).
    """
    por_mes: dict[tuple[int, int], int] = {}
    for d, v in _pares(mensais):
        por_mes[(d.year, d.month)] = v
    meses = sorted(por_mes)[-12:]
    if len(meses) < 12:
        return None
    for anterior, atual in zip(meses, meses[1:], strict=False):
        if _mes_seguinte(anterior) != atual:
            return None
    with localcontext(_CONTEXTO):
        return _acumulado(_fator(por_mes[m]) for m in meses)


def cdi_acumulado_12m(diarios: Iterable[Ponto]) -> int | None:
    """CDI acumulado em 12 meses: produto dos fatores diarios `(1 + taxa_aa)^(1/252)`.

    Cada ponto e a taxa CDI anualizada base 252 do dia util (SGS 4389) em taxa_e4.
    Janela: (ultima data - 1 ano, ultima data]. Exige historico que cubra o inicio da
    janela (um ponto em ou antes dele); senao `None`. Dias sem ponto nao geram fator.
    """
    serie = _pares(diarios)
    if len(serie) < 2:
        return None
    inicio = anos_antes(serie[-1][0], 1)
    if serie[0][0] > inicio:
        return None
    with localcontext(_CONTEXTO):
        diario = _fatores_diarios()
        return _acumulado(diario(v) for d, v in serie if d > inicio)


def cdi_base_100(diarios: Iterable[Ponto], inicio: date | None = None) -> list[Ponto]:
    """Indice do CDI em base 100 (`CEM_E4`) a partir do primeiro ponto em ou depois de `inicio`.

    Mesma regra de `cdi_acumulado_12m`: cada dia posterior ao primeiro multiplica o indice
    pelo fator diario `(1 + taxa_aa)^(1/252)` da propria data. O produto fica em `Decimal`
    e so cada ponto de saida e arredondado (sem acumular arredondamento).
    Lista vazia = "sem dados" (menos de 2 pontos).
    """
    serie = [(d, v) for d, v in _pares(diarios) if inicio is None or d >= inicio]
    if len(serie) < 2:
        return []
    with localcontext(_CONTEXTO):
        diario = _fatores_diarios()
        produto = Decimal(1)
        saida = [Ponto(serie[0][0], CEM_E4)]
        for d, v in serie[1:]:
            produto *= diario(v)
            saida.append(Ponto(d, _inteiro(produto * CEM_E4)))
        return saida


def drawdown_maximo(pontos: Iterable[Ponto]) -> int | None:
    """Maior queda de um pico ate um vale posterior, em taxa_e4 (<= 0). `None` sem 2 pontos."""
    serie = _pares(pontos)
    if len(serie) < 2:
        return None
    pico = serie[0][1]
    pior = 0
    for _, valor in serie[1:]:
        if valor > pico:
            pico = valor
            continue
        queda = variacao_e4(pico, valor)
        if queda is not None and queda < pior:
            pior = queda
    return pior


# ------------------------------------------------------------------ validacoes


def validar_ticker(texto: object) -> str:
    """Normaliza (espacos nas pontas, maiusculas) e valida o ticker do Yahoo."""
    if not isinstance(texto, str):
        raise TickerInvalido("ticker deve ser texto")
    ticker = texto.strip().upper()
    if not _TICKER.fullmatch(ticker):
        raise TickerInvalido("ticker invalido: use A-Z, 0-9 e . ^ = - (ate 15)")
    return ticker


def normalizar_link(url: object) -> str:
    """Chave de deduplicacao de noticias: sem fragmento e sem parametros `utm_*`.

    Esquema e host em minusculas; os demais parametros mantem a ordem original.
    """
    if not isinstance(url, str):
        raise LinkInvalido("link deve ser texto")
    texto = url.strip()
    if not texto or len(texto) > TAMANHO_MAXIMO_URL:
        raise LinkInvalido("link vazio ou longo demais")
    try:
        partes = urlsplit(texto)
        host = partes.hostname
    except ValueError as erro:
        raise LinkInvalido("link malformado") from erro
    esquema = partes.scheme.lower()
    if esquema not in ("http", "https") or not host:
        raise LinkInvalido("link deve ser http(s) com host")
    consulta = [
        (k, v)
        for k, v in parse_qsl(partes.query, keep_blank_values=True)
        if not k.lower().startswith("utm_")
    ]
    netloc = partes.netloc
    arroba = netloc.rfind("@") + 1
    netloc = netloc[:arroba] + netloc[arroba:].lower()
    return urlunsplit((esquema, netloc, partes.path, urlencode(consulta, doseq=True), ""))
