import re
from datetime import date

import httpx
import pytest
from apoio_mercado import ler_fixture, montar_cliente

from assistente.adaptadores.mercado.rede_segura import USER_AGENT
from assistente.adaptadores.mercado.yahoo_chart import FonteYahoo
from assistente.dominio.mercado import Ponto
from assistente.portas.mercado import AtivoNaoEncontradoNaFonte, ErroFonte, FonteCotacoes


def _fonte(manipulador):
    cliente, rede = montar_cliente(manipulador)
    return FonteYahoo(cliente), rede


def _fixture(_: httpx.Request) -> httpx.Response:
    return httpx.Response(200, content=ler_fixture("yahoo_teste.json"))


def test_implementa_a_porta() -> None:
    fonte: FonteCotacoes = _fonte(_fixture)[0]
    assert fonte is not None


def test_le_fechamentos_com_lacuna_e_fuso() -> None:
    fonte, _ = _fonte(_fixture)
    pontos = fonte.buscar_cotacoes("^TESTE", "5y")
    assert pontos == [
        Ponto(date(2026, 11, 30), 1_000_000_000),
        Ponto(date(2026, 12, 1), None),
        Ponto(date(2026, 12, 2), 1_012_345_679),
        Ponto(date(2026, 12, 3), 999_995_000),
    ]


@pytest.mark.parametrize("intervalo", ["5y", "1mo"])
def test_url_so_tem_ticker_e_intervalo(intervalo) -> None:
    fonte, rede = _fonte(_fixture)
    fonte.buscar_cotacoes("  ^bvsp ", intervalo)
    fonte.buscar_cotacoes("usdbrl=x", intervalo)
    caminhos = []
    for req in rede.requisicoes:
        assert req.url.scheme == "https" and req.headers["host"] == "query1.finance.yahoo.com"
        assert dict(req.url.params) == {"range": intervalo, "interval": "1d"}
        assert req.headers["user-agent"] == USER_AGENT
        assert "cookie" not in req.headers
        caminhos.append(req.url.raw_path.decode().split("?")[0])
    assert caminhos == ["/v8/finance/chart/%5EBVSP", "/v8/finance/chart/USDBRL%3DX"]


@pytest.mark.parametrize("ticker", ["", "../admin", "A" * 16, "x y", None])
def test_ticker_invalido_nao_sai_do_pc(ticker) -> None:
    fonte, rede = _fonte(_fixture)
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_cotacoes(ticker, "1mo")
    assert erro.value.codigo == "yahoo:ticker_invalido"
    assert rede.requisicoes == []


def test_intervalo_invalido() -> None:
    fonte, rede = _fonte(_fixture)
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_cotacoes("^BVSP", "max")  # type: ignore[arg-type]
    assert erro.value.codigo == "yahoo:intervalo_invalido"
    assert rede.requisicoes == []


def test_404_vira_nao_encontrado() -> None:
    corpo = ler_fixture("yahoo_nao_encontrado.json")
    fonte, _ = _fonte(lambda r: httpx.Response(404, content=corpo))
    with pytest.raises(AtivoNaoEncontradoNaFonte) as erro:
        fonte.buscar_cotacoes("NAOEXISTE", "5y")
    assert erro.value.codigo == "nao_encontrado"


def test_erro_not_found_no_corpo_vira_nao_encontrado() -> None:
    corpo = ler_fixture("yahoo_nao_encontrado.json")
    fonte, _ = _fonte(lambda r: httpx.Response(200, content=corpo))
    with pytest.raises(AtivoNaoEncontradoNaFonte):
        fonte.buscar_cotacoes("NAOEXISTE", "5y")


@pytest.mark.parametrize("status", [401, 403, 429, 500, 503])
def test_bloqueio_vira_indisponivel(status) -> None:
    fonte, _ = _fonte(lambda r: httpx.Response(status, text="Too Many Requests"))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_cotacoes("^BVSP", "1mo")
    assert erro.value.codigo == "yahoo:indisponivel"
    assert not isinstance(erro.value, AtivoNaoEncontradoNaFonte)


def test_outro_status_vira_codigo_http() -> None:
    fonte, _ = _fonte(lambda r: httpx.Response(418))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_cotacoes("^BVSP", "1mo")
    assert erro.value.codigo == "yahoo:http_418"


@pytest.mark.parametrize(
    "corpo",
    [
        b"<html>consent</html>",
        b"[]",
        b'{"chart":{"result":[],"error":null}}',
        b'{"chart":{"result":null,"error":{"code":"Bad Request"}}}',
        b'{"chart":{"result":[{"timestamp":[1],"indicators":{"quote":[]}}]}}',
        b'{"chart":{"result":[{"timestamp":[1,2],"indicators":{"quote":[{"close":[1.0]}]}}]}}',
        b'{"chart":{"result":[{"timestamp":["x"],"indicators":{"quote":[{"close":[1.0]}]}}]}}',
        b'{"chart":{"result":[{"meta":{"gmtoffset":999999},"timestamp":[1],'
        b'"indicators":{"quote":[{"close":[1.0]}]}}]}}',
        b'{"chart":{"result":[{"timestamp":[0],"indicators":{"quote":[{"close":[NaN]}]}}]}}',
    ],
)
def test_formato_inesperado_vira_codigo(corpo) -> None:
    fonte, _ = _fonte(lambda r: httpx.Response(200, content=corpo))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_cotacoes("^BVSP", "1mo")
    assert erro.value.codigo == "yahoo:formato"
    assert re.fullmatch(r"[a-z0-9_:]{1,40}", str(erro.value))


def test_sem_pregoes_devolve_vazio() -> None:
    corpo = b'{"chart":{"result":[{"meta":{"gmtoffset":0},"indicators":{"quote":[{}]}}]}}'
    fonte, _ = _fonte(lambda r: httpx.Response(200, content=corpo))
    assert fonte.buscar_cotacoes("^BVSP", "1mo") == []


def test_zero_negativo_e_texto_viram_lacuna() -> None:
    corpo = (
        b'{"chart":{"result":[{"meta":{"gmtoffset":0},"timestamp":[0,86400,172800,259200],'
        b'"indicators":{"quote":[{"close":[0.0,"1.5",-3,7]}]}}]}}'
    )
    fonte, _ = _fonte(lambda r: httpx.Response(200, content=corpo))
    valores = [p.valor_e4 for p in fonte.buscar_cotacoes("^BVSP", "1mo")]
    assert valores == [None, None, None, 70000]
