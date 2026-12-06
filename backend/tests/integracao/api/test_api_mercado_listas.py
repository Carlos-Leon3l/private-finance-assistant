"""Lista da casa e lista pessoal pela API (Fase 3a, RF-11). Somente tickers ficticios/publicos.

- A e o primeiro admin; B e C sao membros.
- Lista pessoal: so o dono ve e edita (ids de outro usuario dao 404, sem mudar nada).
- Lista da casa e fontes de noticias: todos leem, so o admin escreve (403 `so_admin`).
- `ja_na_casa`, `limite_lista_pessoal` (20) e `limite_coleta` (120 codigos distintos) sao 409.
- `/mercado/serie` nao revela a lista pessoal de outro usuario.
"""

from datetime import date, timedelta

import pytest
from apoio_acesso import cliente_autenticado, cliente_de, criar_usuario
from apoio_api import V1, assert_problema

from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.mercado import Ponto, serie_yahoo
from assistente.portas.mercado import LIMITE_CODIGOS_COLETA, LIMITE_PESSOAL, EscopoAtivo

SENHA = "senha-ficticia-membro"
CASA = ["^BVSP", "USDBRL=X", "^GSPC"]


@pytest.fixture
def casa(app, config):
    with cliente_autenticado(app) as a:
        for login in ("membro.b", "membro.c"):
            criar_usuario(config.db_path, login, SENHA, segredo=config.segredo)
        with cliente_de(app, "membro.b", SENHA) as b, cliente_de(app, "membro.c", SENHA) as c:
            yield a, b, c


def _codigos(cliente, caminho="/mercado/ativos") -> list[tuple[str, str]]:
    corpo = cliente.get(f"{V1}{caminho}").json()
    ativos = corpo["ativos"] if isinstance(corpo, dict) else corpo
    return [(x["codigo"], x["escopo"]) for x in ativos]


def _novo(cliente, codigo, **extra):
    return cliente.post(
        f"{V1}/mercado/ativos", json={"codigo": codigo, "nome": "Ficticio", "tipo": "acao", **extra}
    )


def test_lista_pessoal_so_o_dono_ve(casa):
    a, b, c = casa
    r = _novo(b, "itub4.sa")  # sem `escopo`: pessoal
    assert r.status_code == 201, r.text
    itub = r.json()
    assert itub["escopo"] == "pessoal" and itub["codigo"] == "ITUB4.SA"
    esperado_b = [*((x, "casa") for x in CASA), ("ITUB4.SA", "pessoal")]
    assert _codigos(b) == esperado_b
    assert _codigos(b, "/mercado") == esperado_b
    for outro in (a, c):
        assert _codigos(outro) == [(x, "casa") for x in CASA]
        assert _codigos(outro, "/mercado") == [(x, "casa") for x in CASA]
        series = outro.get(f"{V1}/mercado/serie").json()["series"]
        assert [s["codigo"] for s in series] == CASA
    series_b = b.get(f"{V1}/mercado/serie").json()["series"]
    assert [s["codigo"] for s in series_b] == [*CASA, "ITUB4.SA"]


def test_bola_ativo_pessoal_de_outro_usuario_404(casa):
    a, b, c = casa
    itub = _novo(b, "ITUB4.SA").json()
    for outro in (a, c):  # nem o admin edita a lista pessoal dos outros
        assert_problema(outro.patch(f"{V1}/mercado/ativos/{itub['id']}", json={"nome": "X"}), 404)
        assert_problema(outro.delete(f"{V1}/mercado/ativos/{itub['id']}"), 404)
    assert b.get(f"{V1}/mercado/ativos").json()[-1] == itub
    r = b.patch(f"{V1}/mercado/ativos/{itub['id']}", json={"nome": "Itau", "ativo": False})
    assert r.status_code == 200 and r.json()["nome"] == "Itau"
    assert ("ITUB4.SA", "pessoal") not in _codigos(b, "/mercado")  # desligado
    assert b.delete(f"{V1}/mercado/ativos/{itub['id']}").status_code == 204


def test_mesmo_codigo_em_duas_listas_pessoais(casa):
    _, b, c = casa
    assert _novo(b, "ITUB4.SA").status_code == 201
    assert _novo(c, "ITUB4.SA").status_code == 201
    assert _codigos(c)[-1] == ("ITUB4.SA", "pessoal")
    corpo = assert_problema(_novo(b, "ITUB4.SA"), 409)
    assert corpo["type"].endswith("ativo_duplicado")


def test_membro_nao_escreve_na_casa_nem_nas_fontes_403(casa):
    a, b, _ = casa
    fonte = a.post(
        f"{V1}/noticias/fontes", json={"nome": "Feed", "url": "https://feed.example/rss"}
    ).json()
    bvsp = b.get(f"{V1}/mercado/ativos").json()[0]
    assert bvsp["escopo"] == "casa"
    tentativas = [
        b.post(
            f"{V1}/mercado/ativos",
            json={"codigo": "VALE3.SA", "nome": "Vale", "tipo": "acao", "escopo": "casa"},
        ),
        b.patch(f"{V1}/mercado/ativos/{bvsp['id']}", json={"nome": "Ibov"}),
        b.delete(f"{V1}/mercado/ativos/{bvsp['id']}"),
        b.post(f"{V1}/noticias/fontes", json={"nome": "F", "url": "https://outro.example/rss"}),
        b.patch(f"{V1}/noticias/fontes/{fonte['id']}", json={"ativa": False}),
        b.delete(f"{V1}/noticias/fontes/{fonte['id']}"),
    ]
    for r in tentativas:
        corpo = assert_problema(r, 403)
        assert corpo["type"].endswith("so_admin")
    # nada mudou, e o membro continua lendo a casa e as fontes
    assert a.get(f"{V1}/mercado/ativos").json()[0] == bvsp
    assert _codigos(a) == [(x, "casa") for x in CASA]
    assert b.get(f"{V1}/noticias/fontes").json() == [fonte]
    # o membro pode pedir a coleta
    assert b.post(f"{V1}/mercado/atualizar").status_code == 202


def test_admin_edita_a_casa_e_todos_veem(casa):
    a, b, c = casa
    r = _novo(a, "PETR4.SA", escopo="casa")
    assert r.status_code == 201 and r.json()["escopo"] == "casa"
    for x in (a, b, c):
        assert _codigos(x)[-1] == ("PETR4.SA", "casa")
    assert a.delete(f"{V1}/mercado/ativos/{r.json()['id']}").status_code == 204
    assert _codigos(b) == [(x, "casa") for x in CASA]


def test_ja_na_casa_409(casa):
    _, b, _ = casa
    corpo = assert_problema(_novo(b, "^bvsp"), 409)
    assert corpo["type"].endswith("ja_na_casa")
    vale = _novo(b, "VALE3.SA").json()
    corpo = assert_problema(
        b.patch(f"{V1}/mercado/ativos/{vale['id']}", json={"codigo": "^GSPC"}), 409
    )
    assert corpo["type"].endswith("ja_na_casa")


def test_codigo_pessoal_que_entra_na_casa_aparece_uma_vez_como_casa(casa):
    a, b, _ = casa
    _novo(b, "PETR4.SA")
    assert _novo(a, "PETR4.SA", escopo="casa").status_code == 201
    no_painel = [x for x in _codigos(b, "/mercado") if x[0] == "PETR4.SA"]
    assert no_painel == [("PETR4.SA", "casa")]


def test_limite_de_20_na_lista_pessoal_409(casa):
    _, b, c = casa
    for i in range(LIMITE_PESSOAL):
        assert _novo(b, f"P{i}").status_code == 201
    corpo = assert_problema(_novo(b, "P99"), 409)
    assert corpo["type"].endswith("limite_lista_pessoal")
    assert len(b.get(f"{V1}/mercado/ativos").json()) == len(CASA) + LIMITE_PESSOAL
    assert _novo(c, "P99").status_code == 201  # o limite e por lista


def test_limite_de_120_codigos_distintos_409(casa, config):
    _, b, _ = casa
    total = len(CASA)
    with abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1) as banco:
        n = 0
        while total < LIMITE_CODIGOS_COLETA:
            login = f"enchedor{n}"
            uid = criar_usuario(config.db_path, login, SENHA, segredo=config.segredo)
            mercado = banco.com_usuario(uid).mercado
            for i in range(min(LIMITE_PESSOAL, LIMITE_CODIGOS_COLETA - total)):
                mercado.adicionar_ativo(f"E{n}X{i}", "X", "acao", EscopoAtivo.PESSOAL)
                total += 1
            n += 1
    corpo = assert_problema(_novo(b, "NOVO3.SA"), 409)
    assert corpo["type"].endswith("limite_coleta")
    assert _novo(b, "E0X0").status_code == 201  # codigo ja coletado nao soma


def test_serie_nao_revela_a_lista_pessoal_de_outro_usuario(casa, config):
    a, b, c = casa
    assert _novo(b, "ITUB4.SA").status_code == 201
    with abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1) as banco:
        banco.mercado.gravar_cotacoes(
            serie_yahoo("ITUB4.SA"),
            [Ponto(date(2026, 1, 2) + timedelta(days=i), 300_000 + i) for i in range(5)],
        )
    params = {"codigos": ["ITUB4.SA", "NADA3.SA"], "periodo": "5a"}
    dono = {s["codigo"]: s for s in b.get(f"{V1}/mercado/serie", params=params).json()["series"]}
    assert dono["ITUB4.SA"]["pontos"] and dono["ITUB4.SA"]["nome"] == "Ficticio"
    for outro in (a, c):  # nem o admin: igual a um codigo que ninguem acompanha
        r = outro.get(f"{V1}/mercado/serie", params=params)
        assert r.status_code == 200
        series = {s["codigo"]: s for s in r.json()["series"]}
        assert series["ITUB4.SA"] == {"codigo": "ITUB4.SA", "nome": None, "pontos": []}
        assert series["NADA3.SA"] == {"codigo": "NADA3.SA", "nome": None, "pontos": []}
