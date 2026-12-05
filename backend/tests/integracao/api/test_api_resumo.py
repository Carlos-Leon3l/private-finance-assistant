"""GET /resumo (RF-08) e o fluxo completo: importar -> classificar (IA falsa) -> resumo."""

import pytest
from apoio_api import ESPERADO, V1, assert_problema, enviar_ofx, id_categoria, todas_transacoes

from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.classificar import processar_proxima_tarefa

TRANSACOES = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"]


def _classificar_tudo(config, ia) -> int:
    """Faz o papel do worker: processa tarefas ate a fila esvaziar."""
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        n = 0
        while processar_proxima_tarefa(banco, banco.fila, ia):
            n += 1
        return n
    finally:
        banco.fechar()


def test_fluxo_completo_importar_classificar_resumo(cliente, config):
    assert enviar_ofx(cliente).status_code == 201
    ia = ClassificadorFalso(respostas={t["descricao"]: t["categoria_esperada"] for t in TRANSACOES})
    assert _classificar_tudo(config, ia) > 0
    assert cliente.get(f"{V1}/tarefas", params={"status": "pendente"}).json() == []

    # O estorno (credito) so pode ir para "Compras" por correcao manual: a IA so recebe
    # categorias compativeis com o sinal e o deixa em revisao.
    revisao = todas_transacoes(cliente, estado="pendente_revisao")
    assert [t["descricao"] for t in revisao] == ["ESTORNO COMPRA LOJA MODA ONLINE"]
    compras = id_categoria(cliente, "Compras")
    r = cliente.patch(
        f"{V1}/transacoes/{revisao[0]['id']}", json={"categoria_id": compras, "criar_regra": False}
    )
    assert r.status_code == 200
    assert todas_transacoes(cliente, estado="na_fila") == []

    for mes, esp in ESPERADO["meses"].items():
        r = cliente.get(f"{V1}/resumo", params={"mes": mes})
        assert r.status_code == 200, r.text
        corpo = r.json()
        assert corpo["mes"] == mes
        assert corpo["entradas"] == esp["entradas_centavos"]
        assert corpo["saidas"] == esp["saidas_centavos"]
        assert corpo["neutras"] == esp["neutras_centavos"]
        assert corpo["saldo_mes"] == esp["saldo_mes_centavos"]
        assert corpo["no_vermelho"] is esp["no_vermelho"]
        assert {c["nome"]: c["total_centavos"] for c in corpo["por_categoria"]} == esp[
            "por_categoria"
        ]
        assert corpo["sem_categoria"]["quantidade"] == 0

    saldo = cliente.get(f"{V1}/resumo", params={"mes": "2026-11"}).json()["saldos_informados"]
    ledger = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["saldo_ledger"]
    assert saldo[0]["valor_centavos"] == ledger["valor_centavos"]
    assert saldo[0]["data"] == ledger["data"]


def test_mes_vazio_zeros(cliente):
    corpo = cliente.get(f"{V1}/resumo", params={"mes": "2020-01"}).json()
    assert corpo["entradas"] == corpo["saidas"] == corpo["saldo_mes"] == 0
    assert corpo["no_vermelho"] is False
    assert corpo["por_categoria"] == []


@pytest.mark.parametrize("params", [{}, {"mes": "2026-00"}, {"mes": "11-2026"}, {"mes": "abc"}])
def test_mes_ausente_ou_invalido_422(cliente, params):
    assert_problema(cliente.get(f"{V1}/resumo", params=params), 422)
