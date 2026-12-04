"""Coletores de mercado (RF-03): BCB SGS, Yahoo Chart e RSS, sobre um cliente seguro."""

from assistente.adaptadores.mercado.bcb_sgs import FonteBCB
from assistente.adaptadores.mercado.rede_segura import ClienteSeguro
from assistente.adaptadores.mercado.rss import FonteRSS
from assistente.adaptadores.mercado.yahoo_chart import FonteYahoo

__all__ = ["ClienteSeguro", "FonteBCB", "FonteRSS", "FonteYahoo"]
