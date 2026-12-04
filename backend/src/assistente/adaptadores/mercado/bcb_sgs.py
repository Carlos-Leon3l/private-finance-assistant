"""Coletor do BCB SGS (RF-03): implementa `FonteIndicadores`.

So o codigo da serie (e, acima de 20 observacoes, um intervalo de datas) sai do PC.
As series usadas vem de `dominio.mercado.INDICADORES_BCB` (fonte unica).

A API `ultimos/N` do SGS aceita no maximo 20 observacoes; acima disso usamos
`dataInicial`/`dataFinal` com folga e cortamos as ultimas N.

Valores chegam como texto (`"15.00"`) e viram taxa_e4 via `para_e4` (Decimal, sem
float). Valor vazio ou nao numerico vira lacuna (`None`), nunca zero.
"""

import json
from collections.abc import Callable
from datetime import date, datetime, timedelta
from decimal import Decimal

from assistente.adaptadores.mercado.rede_segura import ClienteSeguro
from assistente.dominio.mercado import (
    INDICADORES_BCB,
    Periodicidade,
    Ponto,
    ValorMercadoInvalido,
    para_e4,
)
from assistente.portas.mercado import ErroFonte

__all__ = ["BASE_BCB", "LIMITE_ULTIMOS", "MAXIMO_OBSERVACOES", "FonteBCB"]

BASE_BCB = "https://api.bcb.gov.br/dados/serie/bcdata.sgs."
LIMITE_ULTIMOS = 20
MAXIMO_OBSERVACOES = 2600  # ~10 anos de dias uteis (limite de janela do SGS)
_JANELA_MAXIMA_DIAS = 3650


def _periodicidade(sgs: int) -> Periodicidade:
    for indicador in INDICADORES_BCB:
        if indicador.sgs == sgs:
            return indicador.periodicidade
    return Periodicidade.DIARIA


class FonteBCB:
    def __init__(self, rede: ClienteSeguro, *, hoje: Callable[[], date] = date.today) -> None:
        self._rede = rede
        self._hoje = hoje

    def url(self, sgs: int, ultimas: int) -> str:
        if (
            not isinstance(sgs, int)
            or isinstance(sgs, bool)
            or sgs <= 0
            or not isinstance(ultimas, int)
            or isinstance(ultimas, bool)
            or not 1 <= ultimas <= MAXIMO_OBSERVACOES
        ):
            raise ErroFonte("bcb:parametro_invalido")
        if ultimas <= LIMITE_ULTIMOS:
            return f"{BASE_BCB}{sgs}/dados/ultimos/{ultimas}?formato=json"
        if _periodicidade(sgs) is Periodicidade.MENSAL:
            dias = ultimas * 31 + 62
        else:  # dias uteis + feriados com folga
            dias = ultimas * 3 // 2 + 30
        fim = self._hoje()
        inicio = fim - timedelta(days=min(dias, _JANELA_MAXIMA_DIAS))
        return (
            f"{BASE_BCB}{sgs}/dados?formato=json"
            f"&dataInicial={inicio:%d/%m/%Y}&dataFinal={fim:%d/%m/%Y}"
        )

    def buscar_indicador(self, sgs: int, ultimas: int) -> list[Ponto]:
        resposta = self._rede.obter(self.url(sgs, ultimas))
        if resposta.status != 200:
            raise ErroFonte(f"bcb:http_{resposta.status}")
        try:
            dados = json.loads(resposta.corpo, parse_float=Decimal)
        except (ValueError, UnicodeDecodeError):
            raise ErroFonte("bcb:formato") from None
        if not isinstance(dados, list):
            raise ErroFonte("bcb:formato")
        por_data: dict[date, int | None] = {}
        for item in dados:
            if not isinstance(item, dict) or not isinstance(item.get("data"), str):
                raise ErroFonte("bcb:formato")
            try:
                dia = datetime.strptime(item["data"].strip(), "%d/%m/%Y").date()
            except ValueError:
                raise ErroFonte("bcb:formato") from None
            por_data[dia] = _valor(item.get("valor"))
        pontos = [Ponto(d, v) for d, v in sorted(por_data.items())]
        return pontos[-ultimas:]


def _valor(bruto: object) -> int | None:
    if bruto is None or isinstance(bruto, bool) or (isinstance(bruto, str) and not bruto.strip()):
        return None
    try:
        return para_e4(bruto)
    except ValorMercadoInvalido:
        return None
