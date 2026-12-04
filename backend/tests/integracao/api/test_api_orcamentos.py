"""/orcamentos (RF-04) pela API."""

from apoio_api import V1, assert_problema, id_categoria


def test_ciclo_completo(cliente):
    m = id_categoria(cliente, "Mercado")
    assert cliente.get(f"{V1}/orcamentos").json() == []
    r = cliente.put(f"{V1}/orcamentos/{m}", json={"limite_centavos": 80000})
    assert r.status_code == 200
    assert r.json() == {"categoria_id": m, "limite_centavos": 80000}
    cliente.put(f"{V1}/orcamentos/{m}", json={"limite_centavos": 90000})
    assert cliente.get(f"{V1}/orcamentos").json() == [{"categoria_id": m, "limite_centavos": 90000}]
    assert cliente.delete(f"{V1}/orcamentos/{m}").status_code == 204
    assert_problema(cliente.delete(f"{V1}/orcamentos/{m}"), 404)


def test_meta_so_em_saida_422(cliente):
    for nome in ("Salário e Renda", "Investimentos"):
        r = cliente.put(
            f"{V1}/orcamentos/{id_categoria(cliente, nome)}", json={"limite_centavos": 5}
        )
        assert_problema(r, 422)


def test_categoria_inexistente_404(cliente):
    assert_problema(cliente.put(f"{V1}/orcamentos/999999", json={"limite_centavos": 5}), 404)


def test_corpo_invalido_422_sem_eco(cliente):
    m = id_categoria(cliente, "Mercado")
    corpos = (
        {"limite_centavos": 0},
        {"limite_centavos": -1},
        {"limite_centavos": 1.5},
        {"limite_centavos": "abc"},
        {},
        {"limite_centavos": 5, "x": 1},
        {"limite_centavos": 10**13},
    )
    for corpo in corpos:
        r = cliente.put(f"{V1}/orcamentos/{m}", json=corpo)
        assert_problema(r, 422)
        assert "abc" not in r.text


def test_excluir_categoria_remove_meta_e_mover_nao_transfere(cliente):
    a = cliente.post(f"{V1}/categorias", json={"nome": "Pets", "tipo": "saida"}).json()["id"]
    b = cliente.post(f"{V1}/categorias", json={"nome": "Hobby", "tipo": "saida"}).json()["id"]
    cliente.put(f"{V1}/orcamentos/{a}", json={"limite_centavos": 100})
    assert cliente.delete(f"{V1}/categorias/{a}", params={"mover_para": b}).status_code == 204
    assert cliente.get(f"{V1}/orcamentos").json() == []
