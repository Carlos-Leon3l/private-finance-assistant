"""Isolamento A x B pela API (RF-09). Somente extratos ficticios derivados de `exemplos/`.

- A (o dono inicial) importa o OFX de exemplo com descricoes marcadas e valores somados de
  7 centavos; B (membro) importa o CSV de exemplo com outras marcas.
- Em TODAS as rotas GET da API (percorridas pelo OpenAPI), B nunca recebe marca, id ou
  valor de A. Nas rotas com `{id}`, B recebe 404 com ids de A, e nada de A muda.
- Os totais de `/resumo`, `/meses` e `/analise` de B sao iguais aos de um banco que so tem
  os registros de B.
"""

import re
from decimal import Decimal

import pytest
from apoio_acesso import cliente_autenticado, cliente_de, criar_usuario, senhas_rapidas
from apoio_api import CSV, EXEMPLOS, OFX, V1, assert_problema, enviar_csv, enviar_ofx

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

MARCA_A = "MARCAAAA"
MARCA_B = "MARCABBB"
LOGIN_B = "membro.b"
SENHA_B = "senha-ficticia-do-b"
MES = "2026-11"
ROTAS_SO_ADMIN = {f"{V1}/convites", f"{V1}/usuarios"}
PARAMS_GET = {
    f"{V1}/resumo": {"mes": MES},
    f"{V1}/analise": {"de": "2026-11-01", "ate": "2026-11-30"},
    f"{V1}/transacoes": {"por_pagina": 200},
    f"{V1}/categorias": {"incluir_inativas": True},
}


def _ofx_de_a() -> bytes:
    marcado = OFX.replace(b"<MEMO>", f"<MEMO>{MARCA_A} ".encode())

    def mais_7(m: re.Match[bytes]) -> bytes:
        valor = Decimal(m.group(1).decode()) + Decimal("0.07")
        return b"<TRNAMT>" + f"{valor:.2f}".encode()

    return re.sub(rb"<TRNAMT>(-?\d+\.\d\d)", mais_7, marcado)


def _csv_de_b() -> bytes:
    linhas = CSV.decode("utf-8-sig").splitlines()
    saida = [linhas[0]]
    for linha in linhas[1:]:
        campos = linha.split(";")
        campos[1] = f"{MARCA_B} {campos[1]}"
        saida.append(";".join(campos))
    return ("﻿" + "\n".join(saida) + "\n").encode("utf-8")


def _numeros(valor) -> set[int]:
    if isinstance(valor, bool):
        return set()
    if isinstance(valor, int):
        return {valor}
    if isinstance(valor, dict):
        return set().union(*(_numeros(v) for v in valor.values())) if valor else set()
    if isinstance(valor, list):
        return set().union(*(_numeros(v) for v in valor)) if valor else set()
    return set()


def _sem_ids(valor):
    if isinstance(valor, dict):
        return {k: _sem_ids(v) for k, v in valor.items() if not k.endswith("id")}
    if isinstance(valor, list):
        return [_sem_ids(v) for v in valor]
    return valor


def _importar_b(cliente):
    r = enviar_csv(cliente, _csv_de_b(), perfil="exemplo", conta_apelido=f"Conta {MARCA_B}")
    assert r.status_code == 201, r.text


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "casa.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


@pytest.fixture
def casa(config):
    """A (admin, com regra, meta e categoria propria) e B (membro), cada um com o seu extrato."""
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as a:
        assert enviar_ofx(a, _ofx_de_a()).status_code == 201
        cat = a.post(f"{V1}/categorias", json={"nome": f"Cat {MARCA_A}", "tipo": "saida"})
        assert cat.status_code == 201
        cat_a = cat.json()["id"]
        transacoes = a.get(f"{V1}/transacoes", params={"por_pagina": 200}).json()["itens"]
        saida = next(t for t in transacoes if t["sinal"] == "debito")
        r = a.patch(f"{V1}/transacoes/{saida['id']}", json={"categoria_id": cat_a})
        assert r.status_code == 200, r.text
        assert (
            a.put(f"{V1}/orcamentos/{cat_a}", json={"limite_centavos": 77_777}).status_code == 200
        )
        criar_usuario(config.db_path, LOGIN_B, SENHA_B, segredo=config.segredo)
        with cliente_de(app, LOGIN_B, SENHA_B) as b:
            _importar_b(b)
            ids_a = {
                "transacoes": {t["id"] for t in transacoes},
                "importacoes": {i["id"] for i in a.get(f"{V1}/importacoes").json()},
                "categorias": {
                    c["id"]
                    for c in a.get(f"{V1}/categorias", params=PARAMS_GET[f"{V1}/categorias"]).json()
                },
                "regras": {r["id"] for r in a.get(f"{V1}/regras").json()},
                "contas": {c["id"] for c in a.get(f"{V1}/contas").json()},
                "tarefas": {t["id"] for t in a.get(f"{V1}/tarefas").json()},
            }
            assert all(ids_a.values()), ids_a
            valores_a = {abs(t["valor_centavos"]) for t in transacoes}
            yield app, a, b, ids_a, valores_a, cat_a


def _rotas_get_sem_parametro(app) -> list[str]:
    return sorted(
        caminho
        for caminho, ops in app.openapi()["paths"].items()
        if caminho.startswith(V1) and "get" in ops and "{" not in caminho
    )


def test_b_nunca_ve_nada_de_a_em_nenhuma_rota_get(casa):
    app, _a, b, ids_a, valores_a, _ = casa
    rotas = _rotas_get_sem_parametro(app)
    assert len(rotas) >= 15
    for rota in rotas:
        r = b.get(rota, params=PARAMS_GET.get(rota))
        if rota in ROTAS_SO_ADMIN:  # B e membro: as rotas de Pessoas sao so do admin
            assert assert_problema(r, 403)["type"].endswith("so_admin"), rota
            continue
        assert r.status_code in (200, 404), (rota, r.status_code, r.text[:200])
        assert MARCA_A not in r.text, rota
        numeros = _numeros(r.json())
        vazou = {v for v in valores_a if v >= 1000} & numeros
        assert not vazou, (rota, vazou)
    listas = {
        "transacoes": [
            t["id"] for t in b.get(f"{V1}/transacoes", params={"por_pagina": 200}).json()["itens"]
        ],
        "importacoes": [i["id"] for i in b.get(f"{V1}/importacoes").json()],
        "categorias": [
            c["id"] for c in b.get(f"{V1}/categorias", params={"incluir_inativas": True}).json()
        ],
        "regras": [r["id"] for r in b.get(f"{V1}/regras").json()],
        "contas": [c["id"] for c in b.get(f"{V1}/contas").json()],
        "tarefas": [t["id"] for t in b.get(f"{V1}/tarefas").json()],
    }
    assert listas["transacoes"] and listas["categorias"] and listas["contas"]
    for nome, ids in listas.items():
        assert not set(ids) & ids_a[nome], nome
    assert b.get(f"{V1}/orcamentos").json() == []
    # e o contrario tambem: A nao ve B
    assert MARCA_B not in _a.get(f"{V1}/transacoes", params={"por_pagina": 200}).text


def test_b_recebe_404_com_ids_de_a(casa):
    _, a, b, ids_a, _, cat_a = casa
    antes = {
        rota: a.get(rota, params=PARAMS_GET.get(rota)).json()
        for rota in (
            f"{V1}/transacoes",
            f"{V1}/importacoes",
            f"{V1}/categorias",
            f"{V1}/regras",
            f"{V1}/orcamentos",
        )
    }
    cat_b = b.get(f"{V1}/categorias").json()[0]["id"]
    transacao_a = min(ids_a["transacoes"])
    regra_a = min(ids_a["regras"])
    chamadas = [
        ("patch", f"/transacoes/{transacao_a}", {"categoria_id": cat_b}),
        ("delete", f"/importacoes/{min(ids_a['importacoes'])}", None),
        ("patch", f"/categorias/{cat_a}", {"nome": "Roubada"}),
        ("delete", f"/categorias/{cat_a}", None),
        ("patch", f"/regras/{regra_a}", {"ativa": False}),
        ("delete", f"/regras/{regra_a}", None),
        ("put", f"/orcamentos/{cat_a}", {"limite_centavos": 1}),
        ("delete", f"/orcamentos/{cat_a}", None),
    ]
    for metodo, caminho, corpo in chamadas:
        kwargs = {"json": corpo} if corpo is not None else {}
        r = getattr(b, metodo)(f"{V1}{caminho}", **kwargs)
        assert_problema(r, 404)
        assert MARCA_A not in r.text
    # B tambem nao consegue usar a categoria de A nas proprias transacoes
    propria = b.get(f"{V1}/transacoes").json()["itens"][0]["id"]
    assert_problema(b.patch(f"{V1}/transacoes/{propria}", json={"categoria_id": cat_a}), 404)
    depois = {rota: a.get(rota, params=PARAMS_GET.get(rota)).json() for rota in antes}
    assert depois == antes


def test_totais_de_b_iguais_a_um_banco_so_com_b(casa, tmp_path, config):
    _, _a, b, *_ = casa
    sozinho = criar_app(
        carregar_config(
            {
                "ASSISTENTE_DB_PATH": str(tmp_path / "so-b.db"),
                "ASSISTENTE_SEGREDO": "segredo-de-teste",
                "ASSISTENTE_PERFIS_DIR": str(config.perfis_dir),
            }
        ),
        ia=ClassificadorFalso(),
        senhas=senhas_rapidas(),
    )
    with cliente_autenticado(sozinho) as so_b:
        _importar_b(so_b)
        for rota in (f"{V1}/resumo", f"{V1}/meses", f"{V1}/analise"):
            na_casa = b.get(rota, params=PARAMS_GET.get(rota))
            isolado = so_b.get(rota, params=PARAMS_GET.get(rota))
            assert na_casa.status_code == isolado.status_code == 200
            assert _sem_ids(na_casa.json()) == _sem_ids(isolado.json()), rota


def test_b_importa_o_mesmo_arquivo_que_a(config):
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as a:
        assert enviar_ofx(a).status_code == 201
        assert enviar_ofx(a).json()["ja_importado"] is True  # para o proprio A: repetido
        criar_usuario(config.db_path, LOGIN_B, SENHA_B, segredo=config.segredo)
        with cliente_de(app, LOGIN_B, SENHA_B) as b:
            r = enviar_ofx(b)
            assert r.status_code == 201, r.text
            assert not r.json().get("ja_importado")
            assert r.json()["novas"] == a.get(f"{V1}/importacoes").json()[0]["novas"]
