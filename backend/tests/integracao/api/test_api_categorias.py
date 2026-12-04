"""/categorias (RF-04) e /regras (RF-06) pela API."""

from apoio_api import V1, assert_problema, enviar_ofx, id_categoria, todas_transacoes

from assistente.dominio.categoria import CATEGORIAS_PADRAO


def test_lista_categorias_padrao(cliente):
    lista = cliente.get(f"{V1}/categorias").json()
    assert {c["nome"] for c in lista} == {s.nome for s in CATEGORIAS_PADRAO}
    assert set(lista[0]) == {"id", "nome", "tipo", "padrao", "ativa", "protegida", "investimento"}


def test_criar_categoria_201_e_duplicada_409(cliente):
    r = cliente.post(f"{V1}/categorias", json={"nome": "Pets", "tipo": "saida"})
    assert r.status_code == 201
    assert r.json()["nome"] == "Pets" and r.json()["padrao"] is False
    assert_problema(cliente.post(f"{V1}/categorias", json={"nome": "PETS", "tipo": "saida"}), 409)
    assert_problema(cliente.post(f"{V1}/categorias", json={"nome": "saude", "tipo": "saida"}), 409)


def test_criar_categoria_invalida_422(cliente):
    for corpo in (
        {"nome": "", "tipo": "saida"},
        {"nome": "X", "tipo": "outro"},
        {"nome": "X" * 61, "tipo": "saida"},
        {"nome": "X", "tipo": "saida", "padrao": True},
        {"tipo": "saida"},
    ):
        assert_problema(cliente.post(f"{V1}/categorias", json=corpo), 422)


def test_renomear_e_desativar(cliente):
    lazer = id_categoria(cliente, "Lazer")
    r = cliente.patch(f"{V1}/categorias/{lazer}", json={"nome": "Diversao", "ativa": False})
    assert r.status_code == 200
    assert r.json()["nome"] == "Diversao" and r.json()["ativa"] is False
    nomes_ativas = {c["nome"] for c in cliente.get(f"{V1}/categorias").json()}
    assert "Diversao" not in nomes_ativas
    r = cliente.patch(f"{V1}/categorias/{lazer}", json={"ativa": True})
    assert r.json()["ativa"] is True


def test_patch_erros(cliente):
    lazer = id_categoria(cliente, "Lazer")
    outros = id_categoria(cliente, "Outros")
    assert_problema(cliente.patch(f"{V1}/categorias/{lazer}", json={"nome": "Mercado"}), 409)
    corpo = assert_problema(cliente.patch(f"{V1}/categorias/{outros}", json={"ativa": False}), 422)
    assert corpo["type"].endswith("categoria_protegida")
    assert_problema(cliente.patch(f"{V1}/categorias/999999", json={"ativa": False}), 404)


def test_patch_e_tudo_ou_nada(cliente):
    outros = id_categoria(cliente, "Outros")
    assert_problema(
        cliente.patch(f"{V1}/categorias/{outros}", json={"nome": "Diversos", "ativa": False}), 422
    )
    assert id_categoria(cliente, "Outros") == outros  # nome nao mudou


def test_excluir_categoria(cliente):
    enviar_ofx(cliente)
    lazer = id_categoria(cliente, "Lazer")
    compras = id_categoria(cliente, "Compras")
    alvo = todas_transacoes(cliente)[0]
    cliente.patch(
        f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": lazer, "criar_regra": False}
    )

    corpo = assert_problema(cliente.delete(f"{V1}/categorias/{lazer}"), 409)
    assert corpo["em_uso"] == 1
    assert (
        cliente.delete(f"{V1}/categorias/{lazer}", params={"mover_para": compras}).status_code
        == 204
    )
    assert todas_transacoes(cliente, categoria_id=compras)[0]["id"] == alvo["id"]
    assert_problema(cliente.delete(f"{V1}/categorias/{lazer}"), 404)

    corpo = assert_problema(
        cliente.delete(f"{V1}/categorias/{id_categoria(cliente, 'Outros')}"), 422
    )
    assert corpo["type"].endswith("categoria_protegida")
    pets = cliente.post(f"{V1}/categorias", json={"nome": "Pets", "tipo": "saida"}).json()
    assert cliente.delete(f"{V1}/categorias/{pets['id']}").status_code == 204


def test_regras_listar_desativar_excluir(cliente):
    enviar_ofx(cliente)
    alvo = next(t for t in todas_transacoes(cliente) if t["descricao"] == "NETFLIX.COM")
    cat = id_categoria(cliente, "Assinaturas")
    cliente.patch(f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": cat})
    (regra,) = cliente.get(f"{V1}/regras").json()
    assert set(regra) == {"id", "padrao", "sinal", "categoria_id", "ativa"}

    r = cliente.patch(f"{V1}/regras/{regra['id']}", json={"ativa": False})
    assert r.status_code == 200 and r.json()["ativa"] is False
    assert_problema(cliente.patch(f"{V1}/regras/{regra['id']}", json={}), 422)
    assert_problema(cliente.patch(f"{V1}/regras/999999", json={"ativa": True}), 404)
    assert cliente.delete(f"{V1}/regras/{regra['id']}").status_code == 204
    assert_problema(cliente.delete(f"{V1}/regras/{regra['id']}"), 404)
    assert cliente.get(f"{V1}/regras").json() == []


def test_investimento_no_dto_e_patch(cliente):
    lista = {c["nome"]: c for c in cliente.get(f"{V1}/categorias").json()}
    assert lista["Investimentos"]["investimento"] is True
    assert lista["Mercado"]["investimento"] is False
    transf = lista["Transferências entre Contas"]["id"]
    r = cliente.patch(f"{V1}/categorias/{transf}", json={"investimento": True})
    assert r.status_code == 200 and r.json()["investimento"] is True
    r = cliente.patch(f"{V1}/categorias/{transf}", json={"investimento": False})
    assert r.json()["investimento"] is False


def test_investimento_em_saida_422_e_tudo_ou_nada(cliente):
    mercado = id_categoria(cliente, "Mercado")
    r = cliente.patch(f"{V1}/categorias/{mercado}", json={"nome": "Feira", "investimento": True})
    assert_problema(r, 422)
    nomes = {c["nome"] for c in cliente.get(f"{V1}/categorias").json()}
    assert "Mercado" in nomes and "Feira" not in nomes
