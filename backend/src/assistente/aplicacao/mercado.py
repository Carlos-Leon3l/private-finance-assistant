"""Consultas de mercado para a API (RF-05): indicadores, ativos, serie base 100 e noticias.

Todos os calculos financeiros vem de `assistente.dominio.mercado` (inteiros e4, sem float).
Aqui so se escolhem as janelas de leitura e se classifica o `estado` de cada dado:

- `sem_dados`: nenhum ponto guardado;
- `desatualizado`: ultimo dado com mais de 2 dias uteis (seg-sex, sem feriados) ate hoje;
  para indicadores mensais (IPCA), mais de 45 dias desde o FIM do mes de referencia
  (o IPCA de outubro, publicado em novembro, so vence em meados de dezembro);
- `ok`: o resto.

"Hoje" e a data em Brasilia (UTC-03:00 fixo, sem horario de verao), injetada pelo chamador.
"""

import calendar
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta, timezone
from enum import StrEnum
from typing import Literal

from assistente.dominio.mercado import (
    INDICADORES_BCB,
    Grandeza,
    Indicador,
    Periodicidade,
    Ponto,
    SituacaoAtivo,
    TipoAtivo,
    anos_antes,
    base_100,
    cdi_acumulado_12m,
    cdi_base_100,
    ipca_12m,
    limpar_serie,
    serie_yahoo,
    validar_ticker,
    variacao_12m,
    variacao_no_dia,
)
from assistente.portas.mercado import LIMITE_VISIVEIS, EscopoAtivo, RepositorioMercado

__all__ = [
    "DIAS_UTEIS_TOLERADOS",
    "DIAS_TOLERADOS_MENSAL",
    "FUSO_BRASILIA",
    "PONTOS_SPARKLINE",
    "AtivoMercado",
    "Estado",
    "IndicadorMercado",
    "LimiteCodigos",
    "Periodo",
    "ResumoMercado",
    "SerieAtivo",
    "SerieMercado",
    "classificar_estado",
    "consultar_mercado",
    "consultar_serie",
    "dias_uteis_desde",
    "hoje_brasilia",
    "inicio_do_periodo",
]

FUSO_BRASILIA = timezone(timedelta(hours=-3))
DIAS_UTEIS_TOLERADOS = 2
DIAS_TOLERADOS_MENSAL = 45
PONTOS_SPARKLINE = 30
# Folga para achar o ponto "em ou antes de um ano atras" mesmo com feriados longos.
_FOLGA = timedelta(days=31)
# Cobre `PONTOS_SPARKLINE` pregoes (30 dias uteis ~ 42 corridos) com folga para feriados.
_JANELA_RECENTE = timedelta(days=60)
_CODIGO_CDI = "cdi"

Periodo = Literal["1m", "6m", "1a", "5a"]


class LimiteCodigos(ValueError):
    """Mais de `LIMITE_VISIVEIS` codigos pedidos na serie. A mensagem nao ecoa os codigos."""


class Estado(StrEnum):
    OK = "ok"
    DESATUALIZADO = "desatualizado"
    SEM_DADOS = "sem_dados"


@dataclass(frozen=True, slots=True)
class IndicadorMercado:
    codigo: str
    nome: str
    periodicidade: Periodicidade
    grandeza: Grandeza
    taxa_e4: int | None  # grandeza taxa: ultimo publicado (Selic/CDI % a.a.; IPCA % no mes)
    valor_e4: int | None  # grandeza valor: ultimo publicado (PTAX, R$ por US$)
    acumulado_12m_e4: int | None  # CDI e IPCA acumulados em 12 meses; demais: None
    data_referencia: date | None
    estado: Estado


@dataclass(frozen=True, slots=True)
class AtivoMercado:
    id: int
    codigo: str
    nome: str
    tipo: TipoAtivo
    situacao: SituacaoAtivo
    ultimo_valor_e4: int | None
    data_referencia: date | None
    variacao_dia_e4: int | None
    variacao_12m_e4: int | None
    sparkline_e4: list[int]
    estado: Estado
    escopo: EscopoAtivo = EscopoAtivo.CASA


@dataclass(frozen=True, slots=True)
class ResumoMercado:
    indicadores: list[IndicadorMercado]
    ativos: list[AtivoMercado]
    ultima_coleta: datetime | None


@dataclass(frozen=True, slots=True)
class SerieAtivo:
    codigo: str
    nome: str | None
    pontos: list[Ponto]  # base 100 em valor_e4 (1.000.000 = 100); vazia = sem dados


@dataclass(frozen=True, slots=True)
class SerieMercado:
    periodo: Periodo
    inicio: date
    series: list[SerieAtivo]
    cdi: list[Ponto]  # CDI acumulado no periodo, base 100 (referencia)


# ------------------------------------------------------------------ datas e estado


def hoje_brasilia(agora: datetime | None = None) -> date:
    instante = agora if agora is not None else datetime.now(UTC)
    if instante.tzinfo is None:
        instante = instante.replace(tzinfo=UTC)
    return instante.astimezone(FUSO_BRASILIA).date()


def dias_uteis_desde(referencia: date, hoje: date) -> int:
    """Dias de segunda a sexta em (referencia, hoje]. Feriados nao sao descontados."""
    if hoje <= referencia:
        return 0
    semanas, resto = divmod((hoje - referencia).days, 7)
    uteis = semanas * 5
    dia = referencia + timedelta(days=semanas * 7)
    for _ in range(resto):
        dia += timedelta(days=1)
        if dia.weekday() < 5:
            uteis += 1
    return uteis


def _fim_do_mes(dia: date) -> date:
    return dia.replace(day=calendar.monthrange(dia.year, dia.month)[1])


def classificar_estado(
    referencia: date | None, hoje: date, periodicidade: Periodicidade = Periodicidade.DIARIA
) -> Estado:
    if referencia is None:
        return Estado.SEM_DADOS
    if periodicidade is Periodicidade.MENSAL:
        vencido = (hoje - _fim_do_mes(referencia)).days > DIAS_TOLERADOS_MENSAL
    else:
        vencido = dias_uteis_desde(referencia, hoje) > DIAS_UTEIS_TOLERADOS
    return Estado.DESATUALIZADO if vencido else Estado.OK


def _meses_antes(dia: date, meses: int) -> date:
    total = dia.year * 12 + (dia.month - 1) - meses
    ano, mes = divmod(total, 12)
    mes += 1
    return date(ano, mes, min(dia.day, calendar.monthrange(ano, mes)[1]))


def inicio_do_periodo(periodo: Periodo, hoje: date) -> date:
    if periodo == "1m":
        return _meses_antes(hoje, 1)
    if periodo == "6m":
        return _meses_antes(hoje, 6)
    if periodo == "1a":
        return anos_antes(hoje, 1)
    if periodo == "5a":
        return anos_antes(hoje, 5)
    raise ValueError("periodo invalido")


# ------------------------------------------------------------------ consultas


def _janela_12m(repo: RepositorioMercado, serie: str) -> list[Ponto]:
    """Pontos suficientes para variacao/acumulado de 12 meses (sem ler 5 anos)."""
    ultima = repo.ultima_data(serie)
    if ultima is None:
        return []
    return limpar_serie(repo.serie(serie, desde=anos_antes(ultima, 1) - _FOLGA))


def _janela_ativo(repo: RepositorioMercado, serie: str) -> tuple[list[Ponto], list[Ponto]]:
    """So o necessario para o ativo, sem ler 1 ano por ativo: `(recentes, para_12m)`.

    `recentes`: pregoes desde `ultima - _JANELA_RECENTE` (sparkline e variacao no dia; um
    penultimo ponto mais antigo que isso NAO entra, e a variacao no dia fica `None`).
    `para_12m`: o trecho em torno de um ano atras + os recentes (variacao em 12 meses).
    """
    ultima = repo.ultima_data(serie)
    if ultima is None:
        return [], []
    alvo = anos_antes(ultima, 1)
    recentes = limpar_serie(repo.serie(serie, desde=ultima - _JANELA_RECENTE))
    um_ano_atras = repo.serie(serie, desde=alvo - _FOLGA, ate=alvo)
    return recentes, limpar_serie([*um_ano_atras, *recentes])


def _indicador(repo: RepositorioMercado, ind: Indicador, hoje: date) -> IndicadorMercado:
    pontos = _janela_12m(repo, ind.serie)
    ultimo = pontos[-1] if pontos else None
    ultimo_e4 = ultimo.valor_e4 if ultimo else None
    eh_valor = ind.grandeza is Grandeza.VALOR
    if ind.codigo == _CODIGO_CDI:
        acumulado = cdi_acumulado_12m(pontos)
    elif ind.periodicidade is Periodicidade.MENSAL and not eh_valor:
        acumulado = ipca_12m(pontos)
    else:
        acumulado = None
    referencia = ultimo.data if ultimo else None
    return IndicadorMercado(
        codigo=ind.codigo,
        nome=ind.nome,
        periodicidade=ind.periodicidade,
        grandeza=ind.grandeza,
        taxa_e4=None if eh_valor else ultimo_e4,
        valor_e4=ultimo_e4 if eh_valor else None,
        acumulado_12m_e4=acumulado,
        data_referencia=referencia,
        estado=classificar_estado(referencia, hoje, ind.periodicidade),
    )


def consultar_mercado(repo: RepositorioMercado, hoje: date) -> ResumoMercado:
    """Indicadores fixos do BCB + ativos ligados da casa e da lista pessoal do usuario do
    escopo (um codigo nas duas aparece uma vez, como `casa`), cada lista na sua ordem."""
    indicadores = [_indicador(repo, ind, hoje) for ind in INDICADORES_BCB]
    ativos: list[AtivoMercado] = []
    for a in repo.listar_ativos_visiveis(somente_ativos=True):
        recentes, para_12m = _janela_ativo(repo, serie_yahoo(a.codigo))
        ultimo = recentes[-1] if recentes else None
        referencia = ultimo.data if ultimo else None
        ativos.append(
            AtivoMercado(
                id=a.id,
                codigo=a.codigo,
                nome=a.nome,
                tipo=a.tipo,
                situacao=a.situacao,
                ultimo_valor_e4=ultimo.valor_e4 if ultimo else None,
                data_referencia=referencia,
                variacao_dia_e4=variacao_no_dia(recentes),
                variacao_12m_e4=variacao_12m(para_12m),
                sparkline_e4=[
                    p.valor_e4 for p in recentes[-PONTOS_SPARKLINE:] if p.valor_e4 is not None
                ],
                estado=classificar_estado(referencia, hoje),
                escopo=a.escopo,
            )
        )
    return ResumoMercado(
        indicadores=indicadores, ativos=ativos, ultima_coleta=repo.ultimo_sucesso()
    )


def consultar_serie(
    repo: RepositorioMercado, codigos: list[str] | None, periodo: Periodo, hoje: date
) -> SerieMercado:
    """Serie de cada ticker em base 100 desde o inicio do periodo, com o CDI de referencia.

    Sem `codigos`: os ativos ligados visiveis ao usuario (casa + pessoal). Ticker invalido ->
    `TickerInvalido`; mais de `LIMITE_VISIVEIS` -> `LimiteCodigos`. Ticker sem cotacoes ->
    pontos vazios. Privacidade (RF-11): ticker fora da casa e da lista pessoal de quem pede
    (ex.: da lista de outro usuario) tem o MESMO tratamento de um inexistente (pontos
    vazios, nome nulo), para ninguem descobrir o que os outros acompanham.
    """
    inicio = inicio_do_periodo(periodo, hoje)
    nomes = {a.codigo: a.nome for a in repo.listar_ativos_visiveis()}
    if codigos:
        pedidos = list(dict.fromkeys(validar_ticker(c) for c in codigos))
    else:
        pedidos = [a.codigo for a in repo.listar_ativos_visiveis(somente_ativos=True)]
    if len(pedidos) > LIMITE_VISIVEIS:
        raise LimiteCodigos(f"no maximo {LIMITE_VISIVEIS} codigos")
    series = [
        SerieAtivo(
            codigo=c,
            nome=nomes.get(c),
            # cotacoes sao compartilhadas: so le a serie de um codigo visivel a quem pede
            pontos=(
                base_100(repo.serie(serie_yahoo(c), desde=inicio), inicio) if c in nomes else []
            ),
        )
        for c in pedidos
    ]
    cdi = next(i for i in INDICADORES_BCB if i.codigo == _CODIGO_CDI)
    return SerieMercado(
        periodo=periodo,
        inicio=inicio,
        series=series,
        cdi=cdi_base_100(repo.serie(cdi.serie, desde=inicio), inicio),
    )
