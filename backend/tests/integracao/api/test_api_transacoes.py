"""GET /transacoes (filtros/paginacao) e PATCH /transacoes/{id} (RF-04, RF-06, RF-09)."""

import pytest
from apoio_api import ESPERADO, OFX, V1, assert_problema, enviar_ofx, id_categoria, todas_transacoes

ESP = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"]


@pytest.fixture
def importado(cliente):
    assert enviar_ofx(cliente).status_code == 201
    return cliente


def test_lista_paginada_por_data_desc(importado):
    r = importado.get(f"{V1}/transacoes", params={"pagina": 1, "por_pagina": 10})
    corpo = r.json()
    assert set(corpo) == {"itens", "total", "pagina", "por_pagina"}
    assert corpo["total"] == len(ESP)
    assert len(corpo["itens"]) == 10
    datas = [t["data"] for t in todas_transacoes(importado)]
    assert datas == sorted(datas, reverse=True)
    ultima = importado.get(f"{V1}/transacoes", params={"pagina": 6, "por_pagina": 10}).json()
    assert len(ultima["itens"]) == len(ESP) - 50
    assert "fitid" not in corpo["itens"][0]


def test_filtros(importado):
    out = todas_transacoes(importado, mes="2026-10")
    assert len(out) == sum(1 for t in ESP if t["data"].startswith("2026-10"))
    creditos = todas_transacoes(importado, sinal="credito")
    assert creditos and all(t["valor_centavos"] >= 0 for t in creditos)
    busca = todas_transacoes(importado, busca="supermercado")
    assert len(busca) == sum(1 for t in ESP if "SUPERMERCADO" in t["descricao"])
    assert len(todas_transacoes(importado, estado="na_fila")) == len(ESP)
    assert todas_transacoes(importado, estado="classificada") == []
    mercado = id_categoria(importado, "Mercado")
    assert todas_transacoes(importado, categoria_id=mercado) == []


def test_filtro_possivel_duplicata(importado, config):
    import sqlite3

    todas = todas_transacoes(importado)
    marcadas = {todas[0]["id"], todas[3]["id"]}
    conn = sqlite3.connect(config.db_path)
    with conn:
        conn.executemany(
            "UPDATE transacoes SET possivel_duplicata = 1 WHERE id = ?", [(i,) for i in marcadas]
        )
    conn.close()

    sim = todas_transacoes(importado, possivel_duplicata="true")
    assert {t["id"] for t in sim} == marcadas
    assert all(t["possivel_duplicata"] for t in sim)
    nao = todas_transacoes(importado, possivel_duplicata="false")
    assert len(nao) == len(todas) - 2 and not any(t["possivel_duplicata"] for t in nao)
    mes = todas[0]["data"][:7]
    no_mes = todas_transacoes(importado, mes=mes, possivel_duplicata="true")
    assert {t["id"] for t in no_mes} == {t["id"] for t in sim if t["data"].startswith(mes)}
    pagina = importado.get(f"{V1}/transacoes", params={"possivel_duplicata": 1}).json()
    assert pagina["total"] == 2


@pytest.mark.parametrize(
    "params",
    [
        {"possivel_duplicata": "talvez"},
        {"mes": "2026-13"},
        {"mes": "2026-1"},
        {"mes": "0000-01"},
        {"estado": "qualquer"},
        {"sinal": "neutro"},
        {"pagina": 0},
        {"por_pagina": 0},
        {"por_pagina": 201},
        {"categoria_id": "abc"},
        {"busca": "x" * 101},
    ],
)
def test_parametros_invalidos_422(cliente, params):
    corpo = assert_problema(cliente.get(f"{V1}/transacoes", params=params), 422)
    assert corpo["erros"][0]["loc"][0] == "query"


def test_corrigir_cria_regra_e_reaplica(importado):
    alvo = next(
        t for t in todas_transacoes(importado) if t["descricao"] == "SUPERMERCADO BOM PRECO"
    )
    mercado = id_categoria(importado, "Mercado")
    r = importado.patch(f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": mercado})
    assert r.status_code == 200, r.text
    corpo = r.json()
    assert corpo["regra_criada"] is True
    assert corpo["transacao"]["origem"] == "usuario"
    assert corpo["transacao"]["categoria_id"] == mercado
    total = sum(1 for t in ESP if t["descricao"] == "SUPERMERCADO BOM PRECO")
    assert corpo["reaplicadas"] == total - 1
    assert len(todas_transacoes(importado, categoria_id=mercado)) == total
    regras = importado.get(f"{V1}/regras").json()
    assert len(regras) == 1 and regras[0]["sinal"] == "debito"


def test_corrigir_generica_nao_cria_regra(cliente):
    ofx = OFX.replace(b"PIX ENVIADO JOAO SILVA", b"PIX ENVIADO 123")
    assert enviar_ofx(cliente, conteudo=ofx).status_code == 201
    alvo = next(t for t in todas_transacoes(cliente) if t["descricao"] == "PIX ENVIADO 123")
    outros = id_categoria(cliente, "Outros")
    r = cliente.patch(f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": outros})
    assert r.status_code == 200
    assert r.json()["regra_criada"] is False
    assert r.json()["motivo"] == "generica"
    assert cliente.get(f"{V1}/regras").json() == []


def test_corrigir_sem_regra(importado):
    alvo = todas_transacoes(importado)[0]
    cat = id_categoria(importado, "Lazer")
    r = importado.patch(
        f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": cat, "criar_regra": False}
    )
    assert r.status_code == 200
    assert r.json()["regra_criada"] is False and r.json()["reaplicadas"] == 0
    assert importado.get(f"{V1}/regras").json() == []


def test_corrigir_erros(importado):
    alvo = todas_transacoes(importado)[0]
    lazer = id_categoria(importado, "Lazer")
    assert_problema(importado.patch(f"{V1}/transacoes/999999", json={"categoria_id": lazer}), 404)
    assert_problema(
        importado.patch(f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": 999999}), 404
    )
    importado.patch(f"{V1}/categorias/{lazer}", json={"ativa": False})
    assert_problema(
        importado.patch(f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": lazer}), 422
    )
    # campo desconhecido (mass assignment) e corpo ausente
    assert_problema(
        importado.patch(
            f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": lazer, "origem": "ia"}
        ),
        422,
    )
    assert_problema(importado.patch(f"{V1}/transacoes/{alvo['id']}"), 422)


def test_filtro_de_ate_inclusivo(importado):
    todas = todas_transacoes(importado)
    datas = sorted({t["data"] for t in todas})
    de, ate = datas[1], datas[-2]
    esperado = {t["id"] for t in todas if de <= t["data"] <= ate}
    assert esperado and {t["id"] for t in todas_transacoes(importado, de=de, ate=ate)} == esperado
    so_de = todas_transacoes(importado, de=de)
    assert {t["id"] for t in so_de} == {t["id"] for t in todas if t["data"] >= de}
    so_ate = todas_transacoes(importado, ate=ate)
    assert {t["id"] for t in so_ate} == {t["id"] for t in todas if t["data"] <= ate}
    um_dia = todas_transacoes(importado, de=de, ate=de)
    assert {t["id"] for t in um_dia} == {t["id"] for t in todas if t["data"] == de}


def test_filtro_de_ate_combina_com_categoria_e_pagina(importado):
    total = importado.get(f"{V1}/transacoes", params={"de": "2000-01-01", "por_pagina": 5}).json()
    assert total["total"] == len(ESP) and len(total["itens"]) == 5
    assert todas_transacoes(importado, de="2000-01-01", ate="2000-12-31") == []


def test_mes_junto_com_de_ou_ate_da_422(importado):
    for extra in (
        {"de": "2026-10-01"},
        {"ate": "2026-10-31"},
        {"de": "2026-10-01", "ate": "2026-10-31"},
    ):
        r = importado.get(f"{V1}/transacoes", params={"mes": "2026-10", **extra})
        corpo = assert_problema(r, 422)
        assert "2026-10" not in corpo["detail"]


@pytest.mark.parametrize(
    "params", [{"de": "2026-02-30"}, {"ate": "x"}, {"de": "2026-10-02", "ate": "2026-10-01"}]
)
def test_de_ate_invalidos_dao_422(importado, params):
    assert_problema(importado.get(f"{V1}/transacoes", params=params), 422)
