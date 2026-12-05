"""Rede de mercado FICTICIA (sem internet): BCB SGS, Yahoo Chart v8 e um feed RSS inventados.

Usado pelo teste de privacidade de rede (RNF-01) e pelo servidor do E2E/capturas
(`servidor_e2e.py`). Os coletores reais (`FonteBCB`, `FonteYahoo`, `FonteRSS`) rodam sobre
um `ClienteSeguro` com `httpx.MockTransport`: nenhuma requisicao sai do processo e o DNS
e um resolvedor falso. Todos os valores sao inventados e deterministicos (dependem so da
data), entao a segunda coleta (`range=1mo`) confirma os pontos da primeira (`range=5y`).
"""

import json
import math
import zlib
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime, timedelta
from urllib.parse import parse_qs, unquote

import httpx

from assistente.adaptadores.mercado import ClienteSeguro, FonteBCB, FonteRSS, FonteYahoo
from assistente.aplicacao.coletar_mercado import FontesMercado

__all__ = [
    "FEED_FICTICIO",
    "HOST_BCB",
    "HOST_FEED",
    "HOST_YAHOO",
    "IP_FICTICIO",
    "TICKER_INEXISTENTE",
    "RedeFicticia",
]

HOST_BCB = "api.bcb.gov.br"
HOST_YAHOO = "query1.finance.yahoo.com"
HOST_FEED = "noticias.exemplo"  # TLD reservado: nunca existe de verdade
FEED_FICTICIO = f"https://{HOST_FEED}/mercado.xml"
TICKER_INEXISTENTE = "NAOEXISTE3.SA"
# IP publico qualquer para o resolvedor falso: o ClienteSeguro exige IP publico, mas a
# conexao vai ao MockTransport, nunca a um socket.
IP_FICTICIO = "198.51.99.10"

# Valores fixos por serie do SGS (texto, como o BCB devolve).
_TAXAS_BCB = {432: "10.50", 4389: "10.40"}
_IPCA_MENSAL = ("0.31", "0.42", "0.28", "0.36", "0.19", "0.44", "0.33", "0.25", "0.38", "0.29")

_MANCHETES = (
    "Exemplo fictício: bolsa fecha em alta puxada por energia",
    "Exemplo fictício: dólar recua com fluxo estrangeiro",
    "Exemplo fictício: curva de juros fica estável antes do Copom",
    "Exemplo fictício: inflação de serviços desacelera no mês",
    "Exemplo fictício: fundos imobiliários de papel ganham fôlego",
    "Exemplo fictício: índice americano renova máxima",
)


def _dias_uteis(inicio: date, fim: date) -> Iterator[date]:
    dia = inicio
    while dia <= fim:
        if dia.weekday() < 5:
            yield dia
        dia += timedelta(days=1)


def _ultimo_dia_util(hoje: date) -> date:
    dia = hoje
    while dia.weekday() >= 5:
        dia -= timedelta(days=1)
    return dia


def _ptax(dia: date) -> str:
    n = dia.toordinal()
    return f"{5.10 + 0.25 * math.sin(n / 45) + 0.03 * math.sin(n / 7):.4f}"


# Nivel em 2026 dos tickers do seed, em escala plausivel (os valores continuam inventados).
_NIVEL_FICTICIO = {"^BVSP": 128_000.0, "^GSPC": 5_600.0}
_REFERENCIA = date(2026, 1, 1)


def _fechamento(ticker: str, dia: date) -> float:
    """Serie inventada por ticker: tendencia suave + ondas, fase pelo hash do ticker.

    `USDBRL=X` acompanha a PTAX ficticia (cerca de 5,1); indices do seed ficam na casa
    real (Ibovespa ~128 mil pts, S&P 500 ~5,6 mil); outros tickers, entre 10 e 90."""
    if ticker == "USDBRL=X":
        return round(float(_ptax(dia)) + 0.0021, 4)
    semente = zlib.crc32(ticker.encode())
    base = _NIVEL_FICTICIO.get(ticker, 10 + semente % 80)
    fase = (semente % 628) / 100
    deriva = ((semente >> 8) % 5 - 1) / 20_000  # -5% a +15% ao ano
    n = dia.toordinal() - _REFERENCIA.toordinal()
    fator = 1 + deriva * n + 0.04 * math.sin(n / 60 + fase) + 0.01 * math.sin(n / 9 + fase)
    return round(base * max(fator, 0.3), 4)


class RedeFicticia:
    """Responde como BCB, Yahoo e o feed ficticio e registra TODA requisicao recebida."""

    def __init__(self, hoje: Callable[[], date] = date.today) -> None:
        self._hoje = hoje
        self.requisicoes: list[httpx.Request] = []

    # ---------------------------------------------------------------- montagem

    def cliente_seguro(self) -> ClienteSeguro:
        cliente = httpx.Client(transport=httpx.MockTransport(self.responder))
        return ClienteSeguro(cliente, resolvedor=lambda _host, _porta: [IP_FICTICIO])

    def fontes(self) -> FontesMercado:
        rede = self.cliente_seguro()
        return FontesMercado(
            indicadores=FonteBCB(rede, hoje=self._hoje),
            cotacoes=FonteYahoo(rede),
            noticias=FonteRSS(rede),
        )

    # ---------------------------------------------------------------- respostas

    def responder(self, requisicao: httpx.Request) -> httpx.Response:
        self.requisicoes.append(requisicao)
        host = requisicao.headers.get("host", "")
        if host == HOST_BCB:
            return self._bcb(requisicao)
        if host == HOST_YAHOO:
            return self._yahoo(requisicao)
        if host == HOST_FEED:
            return self._feed()
        return httpx.Response(404)

    def _bcb(self, requisicao: httpx.Request) -> httpx.Response:
        caminho = requisicao.url.path
        prefixo = "/dados/serie/bcdata.sgs."
        if not caminho.startswith(prefixo):
            return httpx.Response(404)
        codigo, _, resto = caminho[len(prefixo) :].partition("/")
        sgs = int(codigo)
        hoje = self._hoje()
        if sgs == 433:  # IPCA mensal: dia 1 de cada mes, ate o mes anterior
            meses: list[date] = []
            mes = date(hoje.year, hoje.month, 1)
            for _ in range(61):
                mes = (mes - timedelta(days=1)).replace(day=1)
                meses.append(mes)
            dias = sorted(meses)
        else:
            dias = list(_dias_uteis(hoje - timedelta(days=2000), _ultimo_dia_util(hoje)))
        if resto.startswith("dados/ultimos/"):
            dias = dias[-int(resto.rsplit("/", 1)[-1]) :]
        else:
            consulta = parse_qs(requisicao.url.query.decode())
            de = datetime.strptime(consulta["dataInicial"][0], "%d/%m/%Y").date()
            ate = datetime.strptime(consulta["dataFinal"][0], "%d/%m/%Y").date()
            dias = [d for d in dias if de <= d <= ate]
        if sgs == 1:
            valores = [_ptax(d) for d in dias]
        elif sgs == 433:
            valores = [_IPCA_MENSAL[d.month % len(_IPCA_MENSAL)] for d in dias]
        else:
            valores = [_TAXAS_BCB.get(sgs, "1.00")] * len(dias)
        corpo = [{"data": f"{d:%d/%m/%Y}", "valor": v} for d, v in zip(dias, valores, strict=True)]
        return httpx.Response(200, json=corpo)

    def _yahoo(self, requisicao: httpx.Request) -> httpx.Response:
        prefixo = "/v8/finance/chart/"
        caminho = requisicao.url.path
        if not caminho.startswith(prefixo):
            return httpx.Response(404)
        ticker = unquote(caminho[len(prefixo) :])
        if ticker == TICKER_INEXISTENTE:
            erro = {"chart": {"result": None, "error": {"code": "Not Found"}}}
            return httpx.Response(404, json=erro)
        intervalo = requisicao.url.params.get("range")
        hoje = self._hoje()
        inicio = hoje - timedelta(days=5 * 365 if intervalo == "5y" else 31)
        dias = list(_dias_uteis(inicio, _ultimo_dia_util(hoje)))
        instantes = [
            int(datetime(d.year, d.month, d.day, 18, tzinfo=UTC).timestamp()) for d in dias
        ]
        corpo = {
            "chart": {
                "result": [
                    {
                        "meta": {"symbol": ticker, "gmtoffset": -10800},
                        "timestamp": instantes,
                        "indicators": {
                            "quote": [{"close": [_fechamento(ticker, d) for d in dias]}]
                        },
                    }
                ],
                "error": None,
            }
        }
        return httpx.Response(200, content=json.dumps(corpo).encode())

    def _feed(self) -> httpx.Response:
        agora = datetime.combine(self._hoje(), datetime.min.time(), UTC) + timedelta(hours=12)
        itens = "".join(
            "<item>"
            f"<title>{titulo}</title>"
            f"<link>https://{HOST_FEED}/noticia-{i + 1}</link>"
            f"<pubDate>{(agora - timedelta(hours=5 * i)):%a, %d %b %Y %H:%M:%S} +0000</pubDate>"
            "</item>"
            for i, titulo in enumerate(_MANCHETES)
        )
        xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<rss version="2.0"><channel><title>Feed ficticio</title>'
            f"<link>https://{HOST_FEED}/</link>{itens}</channel></rss>"
        )
        return httpx.Response(
            200, content=xml.encode("utf-8"), headers={"content-type": "application/rss+xml"}
        )
