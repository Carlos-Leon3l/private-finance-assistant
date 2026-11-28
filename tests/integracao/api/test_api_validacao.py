"""Erros 422 RFC 7807 nunca trazem `input` nem o valor enviado (RF-09, RNF-01)."""

import json

import pytest
from apoio_api import OFX, V1, assert_problema

SENTINELA = "SENTINELA-VALOR-ENVIADO-9f3c"


@pytest.mark.parametrize(
    ("metodo", "rota", "kwargs"),
    [
        ("get", "/transacoes", {"params": {"mes": SENTINELA}}),
        ("get", "/transacoes", {"params": {"estado": SENTINELA}}),
        ("get", "/transacoes", {"params": {"pagina": SENTINELA}}),
        ("get", "/transacoes", {"params": {"busca": SENTINELA * 10}}),
        ("get", "/resumo", {"params": {"mes": SENTINELA}}),
        ("get", "/categorias", {"params": {"incluir_inativas": SENTINELA}}),
        ("get", "/tarefas", {"params": {"status": SENTINELA}}),
        ("post", "/categorias", {"json": {"nome": "X", "tipo": SENTINELA}}),
        ("post", "/categorias", {"json": {"nome": SENTINELA * 5, "tipo": "saida"}}),
        ("post", "/categorias", {"json": {"nome": "X", "tipo": "saida", "extra": SENTINELA}}),
        (
            "post",
            "/categorias",
            {"content": SENTINELA, "headers": {"content-type": "application/json"}},
        ),
        ("patch", "/transacoes/1", {"json": {"categoria_id": SENTINELA}}),
        ("patch", "/transacoes/" + SENTINELA, {"json": {"categoria_id": 1}}),
        ("patch", "/regras/1", {"json": {"ativa": SENTINELA}}),
        ("delete", "/categorias/1", {"params": {"mover_para": SENTINELA}}),
        ("post", "/classificacao/reprocessar", {"params": {"incluir_revisao": SENTINELA}}),
        (
            "post",
            "/importacoes",
            {
                "files": {"arquivo": ("e.ofx", OFX)},
                "data": {"conta_apelido": SENTINELA * 10},
            },
        ),
    ],
)
def test_422_sem_input_e_sem_valor_enviado(cliente, metodo, rota, kwargs):
    r = getattr(cliente, metodo)(f"{V1}{rota}", **kwargs)
    corpo = assert_problema(r, 422)
    assert SENTINELA not in r.text
    assert "input" not in json.dumps(corpo)
    assert corpo["erros"]
    for item in corpo["erros"]:
        assert set(item) == {"loc", "type"}
