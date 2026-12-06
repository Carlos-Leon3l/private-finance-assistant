"""/mercado, /noticias e /briefing (Fase 2, RF-05). Somente cotacoes ficticias geradas aqui."""

from datetime import UTC, date, datetime, timedelta

import pytest
from apoio_acesso import cliente_autenticado
from apoio_api import BASE, V1, assert_problema
from fastapi.testclient import TestClient

from assistente.adaptadores.api.rotas.mercado import obter_hoje
from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.mercado import (
    CEM_E4,
    OrigemBriefing,
    Ponto,
    cdi_acumulado_12m,
    serie_bcb,
    serie_yahoo,
    variacao_12m,
    variacao_no_dia,
)
from assistente.portas.fila import TIPO_COLETAR_MERCADO, StatusTarefa
from assistente.portas.mercado import LIMITE_VISIVEIS, NovaNoticia

HOJE = date(2026, 12, 4)  # sexta-feira


@pytest.fixture
def cliente(app):
    app.dependency_overrides[obter_hoje] = lambda: HOJE
    with cliente_autenticado(app) as c:
        yield c


@pytest.fixture
def banco(cliente, config):
    b = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    yield b
    b.fechar()


def _uteis(fim: date, dias: int) -> list[date]:
    datas, d = [], fim - timedelta(days=dias)
    while d <= fim:
        if d.weekday() < 5:
            datas.append(d)
        d += timedelta(days=1)
    return datas


def _serie(fim: date, dias: int, inicial: int, passo: int) -> list[Ponto]:
    return [Ponto(d, inicial + i * passo) for i, d in enumerate(_uteis(fim, dias))]


def _indicador(corpo: dict, codigo: str) -> dict:
    return next(i for i in corpo["indicadores"] if i["codigo"] == codigo)


def _ativo(corpo: dict, codigo: str) -> dict:
    return next(a for a in corpo["ativos"] if a["codigo"] == codigo)


def _sem_float(valor) -> None:
    assert not isinstance(valor, float), valor
    if isinstance(valor, dict):
        for v in valor.values():
            _sem_float(v)
    elif isinstance(valor, list):
        for v in valor:
            _sem_float(v)


# ---------------------------------------------------------------------- GET /mercado


def test_mercado_vazio_sem_dados(cliente):
    r = cliente.get(f"{V1}/mercado")
    assert r.status_code == 200
    corpo = r.json()
    assert [i["codigo"] for i in corpo["indicadores"]] == ["selic", "cdi", "ipca", "ptax"]
    assert all(
        i["estado"] == "sem_dados" and i["taxa_e4"] is None and i["valor_e4"] is None
        for i in corpo["indicadores"]
    )
    grandezas = {i["codigo"]: i["grandeza"] for i in corpo["indicadores"]}
    assert grandezas == {"selic": "taxa", "cdi": "taxa", "ipca": "taxa", "ptax": "valor"}
    assert [a["codigo"] for a in corpo["ativos"]] == ["^BVSP", "USDBRL=X", "^GSPC"]
    assert all(a["estado"] == "sem_dados" for a in corpo["ativos"])
    assert corpo["ultima_coleta"] is None


def test_mercado_com_cotacoes_usa_dominio(cliente, banco):
    bvsp = _serie(HOJE, 400, 1_200_000_000, 10_000)
    cdi = [Ponto(d, 149_000) for d in _uteis(HOJE, 400)]
    selic = [Ponto(d, 150_000) for d in _uteis(HOJE, 10)]
    ipca = [Ponto(date(2025 + (m + 10) // 12, (m + 10) % 12 + 1, 1), 4_000) for m in range(12)]
    with banco.transacao():
        banco.mercado.gravar_cotacoes(serie_yahoo("^BVSP"), bvsp)
        banco.mercado.gravar_cotacoes(serie_bcb(4389), cdi)
        banco.mercado.gravar_cotacoes(serie_bcb(432), selic)
        banco.mercado.gravar_cotacoes(serie_bcb(433), ipca)
        banco.mercado.gravar_cotacoes(serie_bcb(1), [Ponto(date(2026, 12, 3), 54_321)])
        banco.mercado.registrar_coleta("bcb:432")

    corpo = cliente.get(f"{V1}/mercado").json()
    _sem_float(corpo)
    a = _ativo(corpo, "^BVSP")
    assert a["estado"] == "ok" and a["situacao"] == "ok"
    assert a["ultimo_valor_e4"] == bvsp[-1].valor_e4
    assert a["data_referencia"] == HOJE.isoformat()
    assert a["variacao_dia_e4"] == variacao_no_dia(bvsp)
    assert a["variacao_12m_e4"] == variacao_12m(bvsp)
    assert a["sparkline_e4"] == [p.valor_e4 for p in bvsp[-30:]]

    c = _indicador(corpo, "cdi")
    assert c["taxa_e4"] == 149_000 and c["estado"] == "ok"
    assert c["acumulado_12m_e4"] == cdi_acumulado_12m(cdi)
    assert c["valor_e4"] is None
    assert _indicador(corpo, "selic")["acumulado_12m_e4"] is None
    ptax = _indicador(corpo, "ptax")
    assert ptax["valor_e4"] == 54_321 and ptax["taxa_e4"] is None
    assert ptax["acumulado_12m_e4"] is None and ptax["estado"] == "ok"
    assert ptax["data_referencia"] == "2026-12-03"
    ipca_ind = _indicador(corpo, "ipca")
    assert ipca_ind["periodicidade"] == "mensal"
    assert ipca_ind["data_referencia"] == "2026-10-01"
    assert ipca_ind["estado"] == "ok"  # fim de outubro + 34 dias
    assert ipca_ind["acumulado_12m_e4"] is not None
    assert corpo["ultima_coleta"] is not None


def test_mercado_desatualizado(cliente, banco):
    # sexta 04/12: dado de segunda 30/11 tem 4 dias uteis; de terca 01/12, 3; de quarta, 2.
    with banco.transacao():
        banco.mercado.gravar_cotacoes(serie_yahoo("^BVSP"), [Ponto(date(2026, 11, 30), 10)])
        banco.mercado.gravar_cotacoes(serie_yahoo("^GSPC"), [Ponto(date(2026, 12, 2), 10)])
        banco.mercado.gravar_cotacoes(serie_bcb(433), [Ponto(date(2026, 9, 1), 4_000)])
        banco.mercado.gravar_cotacoes(serie_bcb(1), [Ponto(date(2026, 12, 1), 54_321)])
    corpo = cliente.get(f"{V1}/mercado").json()
    assert _ativo(corpo, "^BVSP")["estado"] == "desatualizado"
    assert _ativo(corpo, "^GSPC")["estado"] == "ok"
    assert _ativo(corpo, "^BVSP")["variacao_dia_e4"] is None
    assert _indicador(corpo, "ipca")["estado"] == "desatualizado"  # fim de set. + 65 dias
    assert _indicador(corpo, "ptax")["estado"] == "desatualizado"  # 3 dias uteis


def test_variacao_no_dia_nao_usa_pregao_antigo(cliente, banco):
    # Penultimo pregao ha mais de 60 dias (e outro ~1 ano atras): sem variacao no dia e a
    # sparkline so tem pontos recentes; a variacao em 12 meses continua calculada.
    pontos = [Ponto(date(2025, 12, 3), 50_0000), Ponto(date(2026, 9, 1), 80_0000)]
    pontos.append(Ponto(HOJE, 100_0000))
    with banco.transacao():
        banco.mercado.gravar_cotacoes(serie_yahoo("^BVSP"), pontos)
    a = _ativo(cliente.get(f"{V1}/mercado").json(), "^BVSP")
    assert a["variacao_dia_e4"] is None
    assert a["sparkline_e4"] == [100_0000]
    assert a["variacao_12m_e4"] == variacao_12m(pontos) == 1_000_000


def test_mercado_omite_ativo_desligado(cliente):
    gspc = next(a for a in cliente.get(f"{V1}/mercado/ativos").json() if a["codigo"] == "^GSPC")
    cliente.patch(f"{V1}/mercado/ativos/{gspc['id']}", json={"ativo": False})
    corpo = cliente.get(f"{V1}/mercado").json()
    assert "^GSPC" not in [a["codigo"] for a in corpo["ativos"]]


# ---------------------------------------------------------------- GET /mercado/serie


def test_serie_base_100_com_cdi(cliente, banco):
    with banco.transacao():
        banco.mercado.gravar_cotacoes(serie_yahoo("^BVSP"), _serie(HOJE, 800, 100_0000, 1_000))
        banco.mercado.gravar_cotacoes(
            serie_bcb(4389), [Ponto(d, 149_000) for d in _uteis(HOJE, 800)]
        )
    r = cliente.get(
        f"{V1}/mercado/serie", params={"codigos": ["^bvsp", "PETR4.SA"], "periodo": "1a"}
    )
    assert r.status_code == 200, r.text
    corpo = r.json()
    _sem_float(corpo)
    assert corpo["periodo"] == "1a" and corpo["inicio"] == "2025-12-04"
    bvsp, petr = corpo["series"]
    assert bvsp["codigo"] == "^BVSP" and bvsp["nome"] == "Ibovespa"
    assert bvsp["pontos"][0] == {"data": "2025-12-04", "valor_e4": CEM_E4}
    assert bvsp["pontos"][-1]["valor_e4"] > CEM_E4
    assert petr == {"codigo": "PETR4.SA", "nome": None, "pontos": []}
    assert corpo["cdi"][0]["valor_e4"] == CEM_E4
    assert corpo["cdi"][-1]["data"] == HOJE.isoformat()
    assert CEM_E4 < corpo["cdi"][-1]["valor_e4"] < 120 * 10_000

    padrao = cliente.get(f"{V1}/mercado/serie").json()
    assert padrao["periodo"] == "1a"
    assert [s["codigo"] for s in padrao["series"]] == ["^BVSP", "USDBRL=X", "^GSPC"]
    curto = cliente.get(f"{V1}/mercado/serie", params={"periodo": "1m"}).json()
    assert curto["inicio"] == "2026-11-04"


def test_serie_parametros_invalidos_422(cliente):
    assert_problema(cliente.get(f"{V1}/mercado/serie", params={"periodo": "2a"}), 422)
    corpo = assert_problema(
        cliente.get(f"{V1}/mercado/serie", params={"codigos": ["<script>"]}), 422
    )
    assert "<script>" not in str(corpo)
    muitos = [f"T{i}" for i in range(LIMITE_VISIVEIS + 1)]
    assert_problema(cliente.get(f"{V1}/mercado/serie", params={"codigos": muitos}), 422)
    corpo = assert_problema(cliente.get(f"{V1}/mercado/serie", params={"codigos": ["A" * 16]}), 422)
    assert corpo["erros"][0]["type"] == "string_too_long"


def test_serie_limite_proprio_422_e_value_error_interno_500(cliente, monkeypatch):
    from assistente.adaptadores.api.rotas import mercado as rotas_mercado
    from assistente.aplicacao.mercado import LimiteCodigos

    def limite(*_a, **_k):
        raise LimiteCodigos("no maximo 30 codigos")

    def interno(*_a, **_k):
        raise ValueError("SEGREDO-INTERNO")

    monkeypatch.setattr(rotas_mercado, "consultar_serie", limite)
    corpo = assert_problema(cliente.get(f"{V1}/mercado/serie"), 422)
    assert corpo["type"].endswith("codigos_invalidos")
    monkeypatch.setattr(rotas_mercado, "consultar_serie", interno)
    with TestClient(
        cliente.app, base_url=BASE, raise_server_exceptions=False, cookies=cliente.cookies
    ) as c:
        r = c.get(f"{V1}/mercado/serie")
    assert_problema(r, 500)
    assert "SEGREDO-INTERNO" not in r.text


# --------------------------------------------------------------------- CRUD ativos


def test_crud_ativos(cliente):
    r = cliente.post(
        f"{V1}/mercado/ativos",
        json={"codigo": " petr4.sa ", "nome": "Petrobras", "tipo": "acao", "escopo": "casa"},
    )
    assert r.status_code == 201, r.text
    novo = r.json()
    assert novo["codigo"] == "PETR4.SA" and novo["ordem"] == 4 and novo["ativo"] is True
    assert novo["situacao"] == "ok" and novo["escopo"] == "casa"
    assert len(cliente.get(f"{V1}/mercado/ativos").json()) == 4

    r = cliente.patch(f"{V1}/mercado/ativos/{novo['id']}", json={"nome": "Petro", "ordem": 0})
    assert r.status_code == 200 and r.json()["nome"] == "Petro" and r.json()["ordem"] == 0
    assert cliente.get(f"{V1}/mercado/ativos").json()[0]["codigo"] == "PETR4.SA"

    assert cliente.delete(f"{V1}/mercado/ativos/{novo['id']}").status_code == 204
    assert_problema(cliente.delete(f"{V1}/mercado/ativos/{novo['id']}"), 404)
    assert_problema(cliente.patch(f"{V1}/mercado/ativos/999", json={"nome": "X"}), 404)


def test_ativo_repetido_409(cliente):
    corpo = assert_problema(
        cliente.post(
            f"{V1}/mercado/ativos",
            json={"codigo": "^bvsp", "nome": "B", "tipo": "indice", "escopo": "casa"},
        ),
        409,
    )
    assert corpo["type"].endswith("ativo_duplicado")
    gspc = cliente.get(f"{V1}/mercado/ativos").json()[2]
    assert_problema(
        cliente.patch(f"{V1}/mercado/ativos/{gspc['id']}", json={"codigo": "^BVSP"}), 409
    )


def test_ativo_invalido_422_sem_ecoar(cliente):
    for corpo in (
        {"codigo": "<img src=x>", "nome": "X", "tipo": "acao"},
        {"codigo": "PETR4", "nome": "X", "tipo": "cripto"},
        {"codigo": "PETR4", "nome": "", "tipo": "acao"},
        {"codigo": "PETR4", "nome": "X", "tipo": "acao", "extra": 1},
        {"codigo": "A" * 21, "nome": "X", "tipo": "acao"},
    ):
        r = cliente.post(f"{V1}/mercado/ativos", json=corpo)
        assert_problema(r, 422)
        assert "img src" not in r.text
    assert len(cliente.get(f"{V1}/mercado/ativos").json()) == 3


def test_limite_de_30_ativos_422(cliente):
    for i in range(27):
        r = cliente.post(
            f"{V1}/mercado/ativos",
            json={"codigo": f"T{i}", "nome": "X", "tipo": "acao", "escopo": "casa"},
        )
        assert r.status_code == 201
    corpo = assert_problema(
        cliente.post(
            f"{V1}/mercado/ativos",
            json={"codigo": "T99", "nome": "X", "tipo": "acao", "escopo": "casa"},
        ),
        422,
    )
    assert corpo["type"].endswith("limite_ativos")


# --------------------------------------------------------------------- CRUD fontes


def test_crud_fontes(cliente):
    assert cliente.get(f"{V1}/noticias/fontes").json() == []
    r = cliente.post(
        f"{V1}/noticias/fontes", json={"nome": "Feed", "url": "https://feed.example/rss"}
    )
    assert r.status_code == 201, r.text
    fonte = r.json()
    assert fonte == {
        "id": fonte["id"],
        "nome": "Feed",
        "url": "https://feed.example/rss",
        "ativa": True,
    }
    r = cliente.patch(f"{V1}/noticias/fontes/{fonte['id']}", json={"ativa": False})
    assert r.status_code == 200 and r.json()["ativa"] is False
    assert cliente.delete(f"{V1}/noticias/fontes/{fonte['id']}").status_code == 204
    assert_problema(cliente.delete(f"{V1}/noticias/fontes/{fonte['id']}"), 404)
    assert_problema(cliente.patch(f"{V1}/noticias/fontes/999", json={"ativa": True}), 404)


def test_fonte_repetida_409_e_invalida_422(cliente):
    url = "https://feed.example/rss"
    cliente.post(f"{V1}/noticias/fontes", json={"nome": "A", "url": url})
    corpo = assert_problema(
        cliente.post(f"{V1}/noticias/fontes", json={"nome": "B", "url": url}), 409
    )
    assert corpo["type"].endswith("fonte_duplicada")
    for ruim in ("http://feed.example/rss", "ftp://x.example/a", "javascript:alert(1)", "x" * 501):
        r = cliente.post(f"{V1}/noticias/fontes", json={"nome": "C", "url": ruim})
        assert_problema(r, 422)
        assert ruim not in r.text
    assert len(cliente.get(f"{V1}/noticias/fontes").json()) == 1


# ------------------------------------------------------------------------ noticias


def test_noticias_limite(cliente, banco):
    fonte = banco.mercado.adicionar_fonte("Feed", "https://feed.example/rss")
    base = datetime(2026, 12, 1, tzinfo=UTC)
    itens = [
        NovaNoticia(f"Manchete {i}", f"https://feed.example/n/{i}", base + timedelta(hours=i))
        for i in range(25)
    ]
    banco.mercado.gravar_noticias(fonte.id, itens)
    lista = cliente.get(f"{V1}/noticias").json()
    assert len(lista) == 20
    assert lista[0]["titulo"] == "Manchete 24" and lista[0]["fonte_nome"] == "Feed"
    assert set(lista[0]) == {"id", "fonte_id", "fonte_nome", "titulo", "link", "publicada_em"}
    assert len(cliente.get(f"{V1}/noticias", params={"limite": 100}).json()) == 25
    assert len(cliente.get(f"{V1}/noticias", params={"limite": 3}).json()) == 3
    for ruim in (0, 101, "x"):
        assert_problema(cliente.get(f"{V1}/noticias", params={"limite": ruim}), 422)


# ----------------------------------------------------------- atualizar e briefing


def test_atualizar_enfileira_idempotente(cliente):
    r1 = cliente.post(f"{V1}/mercado/atualizar")
    r2 = cliente.post(f"{V1}/mercado/atualizar")
    assert r1.status_code == r2.status_code == 202
    assert r1.json() == r2.json() and set(r1.json()) == {"tarefa_id"}
    pendentes = cliente.get(f"{V1}/tarefas", params={"status": StatusTarefa.PENDENTE}).json()
    assert [(t["id"], t["tipo"], t["itens"]) for t in pendentes] == [
        (r1.json()["tarefa_id"], TIPO_COLETAR_MERCADO, 0)
    ]


def test_briefing_404_e_ultimo(cliente, banco):
    corpo = assert_problema(cliente.get(f"{V1}/briefing"), 404)
    assert corpo["type"].endswith("briefing_inexistente")
    banco.mercado.salvar_briefing(OrigemBriefing.DETERMINISTICO, "Primeiro.", {"a": 1})
    banco.mercado.salvar_briefing(OrigemBriefing.IA, "Segundo resumo.", {"a": 2})
    r = cliente.get(f"{V1}/briefing")
    assert r.status_code == 200
    assert r.json()["texto"] == "Segundo resumo." and r.json()["origem"] == "ia"
    assert set(r.json()) == {"id", "gerado_em", "origem", "texto"}


# ------------------------------------------------------- borda (Host e Origin)


ESCRITAS = [
    ("post", "/mercado/atualizar", None),
    ("post", "/mercado/ativos", {"codigo": "VALE3.SA", "nome": "Vale", "tipo": "acao"}),
    ("patch", "/mercado/ativos/1", {"nome": "Ibov"}),
    ("delete", "/mercado/ativos/1", None),
    ("post", "/noticias/fontes", {"nome": "F", "url": "https://feed.example/rss"}),
    ("patch", "/noticias/fontes/1", {"ativa": False}),
    ("delete", "/noticias/fontes/1", None),
]


@pytest.mark.parametrize(("metodo", "caminho", "corpo"), ESCRITAS)
def test_escrita_com_origem_externa_403(cliente, metodo, caminho, corpo):
    kwargs = {"headers": {"origin": "http://site.example"}}
    if corpo is not None:
        kwargs["json"] = corpo
    assert_problema(getattr(cliente, metodo)(f"{V1}{caminho}", **kwargs), 403)


def test_escritas_nao_mudaram_nada_com_origem_externa(cliente):
    for metodo, caminho, corpo in ESCRITAS:
        kwargs = {"headers": {"origin": "http://site.example"}}
        if corpo is not None:
            kwargs["json"] = corpo
        getattr(cliente, metodo)(f"{V1}{caminho}", **kwargs)
    assert len(cliente.get(f"{V1}/mercado/ativos").json()) == 3
    assert cliente.get(f"{V1}/noticias/fontes").json() == []
    assert cliente.get(f"{V1}/tarefas").json() == []


@pytest.mark.parametrize("caminho", ["/mercado", "/mercado/ativos", "/noticias", "/briefing"])
def test_host_desconhecido_400(app, caminho):
    with TestClient(app, base_url="http://malicioso.example") as c:
        assert_problema(c.get(f"{V1}{caminho}"), 400)
        assert_problema(c.post(f"{V1}/mercado/atualizar"), 400)
