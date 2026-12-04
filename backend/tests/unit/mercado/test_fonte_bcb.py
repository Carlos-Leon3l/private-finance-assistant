import re
from datetime import date

import httpx
import pytest
from apoio_mercado import ler_fixture, montar_cliente

from assistente.adaptadores.mercado.bcb_sgs import FonteBCB
from assistente.dominio.mercado import INDICADORES_BCB, Ponto
from assistente.portas.mercado import ErroFonte, FonteIndicadores

HOJE = date(2026, 12, 4)


def _fonte(manipulador):
    cliente, rede = montar_cliente(manipulador)
    return FonteBCB(cliente, hoje=lambda: HOJE), rede


def test_implementa_a_porta() -> None:
    fonte: FonteIndicadores = _fonte(lambda r: httpx.Response(200, json=[]))[0]
    assert fonte is not None


def test_le_serie_com_lacuna_sem_float() -> None:
    fonte, rede = _fonte(lambda r: httpx.Response(200, content=ler_fixture("bcb_432.json")))
    pontos = fonte.buscar_indicador(432, 3)
    assert pontos == [
        Ponto(date(2026, 12, 1), 125000),
        Ponto(date(2026, 12, 2), None),
        Ponto(date(2026, 12, 3), 122500),
    ]
    url = rede.requisicoes[0].url
    assert url.host == "8.8.8.8"
    assert rede.requisicoes[0].headers["host"] == "api.bcb.gov.br"
    assert url.path == "/dados/serie/bcdata.sgs.432/dados/ultimos/3"
    assert dict(url.params) == {"formato": "json"}


@pytest.mark.parametrize("indicador", INDICADORES_BCB, ids=lambda i: i.codigo)
def test_url_so_tem_codigo_da_serie(indicador) -> None:
    fonte, rede = _fonte(lambda r: httpx.Response(200, json=[]))
    fonte.buscar_indicador(indicador.sgs, 20)
    fonte.buscar_indicador(indicador.sgs, 260)
    padrao = rf"/dados/serie/bcdata\.sgs\.{indicador.sgs}/dados(/ultimos/\d+)?"
    for req in rede.requisicoes:
        assert req.url.scheme == "https" and req.headers["host"] == "api.bcb.gov.br"
        assert re.fullmatch(padrao, req.url.path)
        assert set(req.url.params) <= {"formato", "dataInicial", "dataFinal"}
        for chave in ("dataInicial", "dataFinal"):
            if chave in req.url.params:
                assert re.fullmatch(r"\d{2}/\d{2}/\d{4}", req.url.params[chave])


def test_cdi_usa_4389_e_nao_12() -> None:
    assert {i.codigo: i.sgs for i in INDICADORES_BCB}["cdi"] == 4389


def test_acima_de_20_usa_intervalo_e_corta_as_ultimas() -> None:
    serie = [{"data": f"{d:02d}/11/2026", "valor": f"{d}.5"} for d in range(1, 31)]
    fonte, rede = _fonte(lambda r: httpx.Response(200, json=serie))
    pontos = fonte.buscar_indicador(4389, 25)
    assert len(pontos) == 25
    assert pontos[-1] == Ponto(date(2026, 11, 30), 305000)
    assert rede.requisicoes[0].url.params["dataFinal"] == "04/12/2026"


def test_mensal_acima_de_20_janela_mais_longa() -> None:
    fonte, rede = _fonte(lambda r: httpx.Response(200, json=[]))
    fonte.buscar_indicador(433, 24)
    inicial = rede.requisicoes[0].url.params["dataInicial"]
    assert int(inicial[-4:]) <= 2024


@pytest.mark.parametrize(("sgs", "ultimas"), [(0, 1), (-1, 5), (432, 0), (432, 10**6), (True, 1)])
def test_parametros_invalidos(sgs, ultimas) -> None:
    fonte, rede = _fonte(lambda r: httpx.Response(200, json=[]))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_indicador(sgs, ultimas)
    assert erro.value.codigo == "bcb:parametro_invalido"
    assert rede.requisicoes == []


@pytest.mark.parametrize(
    ("resposta", "codigo"),
    [
        (httpx.Response(500, text="erro interno com detalhes"), "bcb:http_500"),
        (httpx.Response(404, text="nao achou"), "bcb:http_404"),
        (httpx.Response(200, text="<html>manutencao</html>"), "bcb:formato"),
        (httpx.Response(200, json={"erro": "x"}), "bcb:formato"),
        (httpx.Response(200, json=[{"data": "2026-12-01", "valor": "1"}]), "bcb:formato"),
        (httpx.Response(200, json=[{"valor": "1"}]), "bcb:formato"),
    ],
)
def test_falhas_viram_codigo(resposta, codigo) -> None:
    fonte, _ = _fonte(lambda r: resposta)
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_indicador(432, 5)
    assert erro.value.codigo == codigo
    assert re.fullmatch(r"[a-z0-9_:]{1,40}", str(erro.value))


def test_valor_nao_numerico_vira_lacuna() -> None:
    serie = [{"data": "01/12/2026", "valor": "abc"}, {"data": "02/12/2026", "valor": None}]
    fonte, _ = _fonte(lambda r: httpx.Response(200, json=serie))
    assert [p.valor_e4 for p in fonte.buscar_indicador(432, 2)] == [None, None]
