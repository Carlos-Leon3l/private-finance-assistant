"""Coletor do Yahoo Finance Chart v8 (RF-03): implementa `FonteCotacoes`.

So o ticker (normalizado com `strip().upper()`) e o intervalo saem do PC, com
User-Agent generico e sem cookie. Formato validado em 2026-12-04:
`chart.result[0].timestamp[]` + `indicators.quote[0].close[]` + `meta.gmtoffset`.

- 404 ou `chart.error.code == "Not Found"` -> `AtivoNaoEncontradoNaFonte`;
- 401/403/429 e 5xx -> `ErroFonte("yahoo:indisponivel")`;
- formato inesperado -> `ErroFonte("yahoo:formato")`;
- `close` nulo, nao numerico ou <= 0 -> lacuna (`None`), nunca zero.

Numeros sao lidos com `parse_float=Decimal` (nunca passam por float).
"""

import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from urllib.parse import quote

from assistente.adaptadores.mercado.rede_segura import ClienteSeguro
from assistente.dominio.mercado import (
    Ponto,
    TickerInvalido,
    ValorMercadoInvalido,
    para_e4,
    validar_ticker,
)
from assistente.portas.mercado import (
    AtivoNaoEncontradoNaFonte,
    ErroFonte,
    IntervaloCotacoes,
)

__all__ = ["BASE_YAHOO", "FonteYahoo"]

BASE_YAHOO = "https://query1.finance.yahoo.com/v8/finance/chart/"
_INTERVALOS = frozenset({"5y", "1mo"})
_INDISPONIVEL = frozenset({401, 403, 429})


def _rejeitar_constante(_: str) -> Any:
    raise ValueError("constante JSON nao suportada")


class FonteYahoo:
    def __init__(self, rede: ClienteSeguro) -> None:
        self._rede = rede

    def url(self, ticker: str, intervalo: IntervaloCotacoes) -> str:
        try:
            codigo = validar_ticker(ticker)
        except TickerInvalido:
            raise ErroFonte("yahoo:ticker_invalido") from None
        if intervalo not in _INTERVALOS:
            raise ErroFonte("yahoo:intervalo_invalido")
        return f"{BASE_YAHOO}{quote(codigo, safe='')}?range={intervalo}&interval=1d"

    def buscar_cotacoes(self, ticker: str, intervalo: IntervaloCotacoes) -> list[Ponto]:
        resposta = self._rede.obter(self.url(ticker, intervalo))
        if resposta.status == 404:
            raise AtivoNaoEncontradoNaFonte()
        if resposta.status in _INDISPONIVEL or resposta.status >= 500:
            raise ErroFonte("yahoo:indisponivel")
        if resposta.status != 200:
            raise ErroFonte(f"yahoo:http_{resposta.status}")
        try:
            dados = json.loads(
                resposta.corpo, parse_float=Decimal, parse_constant=_rejeitar_constante
            )
        except (ValueError, UnicodeDecodeError):
            raise ErroFonte("yahoo:formato") from None
        return _pontos(dados)


def _pontos(dados: object) -> list[Ponto]:
    chart = dados.get("chart") if isinstance(dados, dict) else None
    if not isinstance(chart, dict):
        raise ErroFonte("yahoo:formato")
    erro = chart.get("error")
    if isinstance(erro, dict) and erro.get("code") == "Not Found":
        raise AtivoNaoEncontradoNaFonte()
    resultado = chart.get("result")
    if erro is not None or not isinstance(resultado, list) or not resultado:
        raise ErroFonte("yahoo:formato")
    serie = resultado[0]
    if not isinstance(serie, dict):
        raise ErroFonte("yahoo:formato")
    instantes = serie.get("timestamp")
    if instantes is None:  # sem pregoes no periodo
        return []
    meta = serie.get("meta") if isinstance(serie.get("meta"), dict) else {}
    deslocamento = meta.get("gmtoffset", 0)
    try:
        cotacao = serie["indicators"]["quote"][0]
        fechamentos = cotacao.get("close")
    except (KeyError, IndexError, TypeError, AttributeError):
        raise ErroFonte("yahoo:formato") from None
    if (
        not isinstance(instantes, list)
        or not isinstance(fechamentos, list)
        or len(instantes) != len(fechamentos)
        or not isinstance(deslocamento, int)
        or isinstance(deslocamento, bool)
        or abs(deslocamento) > 14 * 3600
    ):
        raise ErroFonte("yahoo:formato")
    por_data: dict[date, int | None] = {}
    for instante, fechamento in zip(instantes, fechamentos, strict=True):
        if not isinstance(instante, int) or isinstance(instante, bool):
            raise ErroFonte("yahoo:formato")
        try:
            dia = (datetime.fromtimestamp(instante, UTC) + timedelta(seconds=deslocamento)).date()
        except (OverflowError, OSError, ValueError):
            raise ErroFonte("yahoo:formato") from None
        por_data[dia] = _valor(fechamento)
    return [Ponto(d, v) for d, v in sorted(por_data.items())]


def _valor(bruto: object) -> int | None:
    if bruto is None or isinstance(bruto, bool) or not isinstance(bruto, int | Decimal):
        return None
    try:
        valor = para_e4(bruto)
    except ValorMercadoInvalido:
        return None
    return valor if valor > 0 else None
