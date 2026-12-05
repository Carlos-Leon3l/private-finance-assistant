"""GET /meses (RF-07 da fase frontend): totais por mes identicos aos de /resumo."""

from apoio_api import ESPERADO, V1, enviar_csv, enviar_ofx, id_categoria, todas_transacoes

from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.classificar import processar_proxima_tarefa

CAMPOS_TOTAIS = ("entradas", "saidas", "saldo_mes", "no_vermelho")


def _classificar_tudo(config, ia) -> None:
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        while processar_proxima_tarefa(banco, banco.fila, ia):
            pass
    finally:
        banco.fechar()


def _importar_exemplos(cliente) -> None:
    assert enviar_ofx(cliente).status_code == 201
    r = enviar_csv(cliente, perfil="exemplo", conta_apelido="Conta CSV")
    assert r.status_code == 201, r.text


def _conferir_contra_resumo(cliente) -> list[dict]:
    r = cliente.get(f"{V1}/meses")
    assert r.status_code == 200, r.text
    meses = r.json()
    assert meses, "esperava meses com transacoes"
    for item in meses:
        assert set(item) == {
            "mes",
            "quantidade",
            "entradas",
            "saidas",
            "saldo_mes",
            "no_vermelho",
            "primeira_data",
            "ultima_data",
        }
        resumo = cliente.get(f"{V1}/resumo", params={"mes": item["mes"]}).json()
        assert {c: item[c] for c in CAMPOS_TOTAIS} == {c: resumo[c] for c in CAMPOS_TOTAIS}

        pagina = cliente.get(f"{V1}/transacoes", params={"mes": item["mes"]}).json()
        assert item["quantidade"] == pagina["total"]
        datas = [t["data"] for t in todas_transacoes(cliente, mes=item["mes"])]
        assert (item["primeira_data"], item["ultima_data"]) == (min(datas), max(datas))
        assert all(d.startswith(item["mes"]) for d in datas)
    return meses


def test_banco_vazio_lista_vazia(cliente):
    r = cliente.get(f"{V1}/meses")
    assert r.status_code == 200
    assert r.json() == []


def test_meses_iguais_ao_resumo_sem_categoria(cliente):
    _importar_exemplos(cliente)
    meses = _conferir_contra_resumo(cliente)
    nomes = [m["mes"] for m in meses]
    assert nomes == sorted(nomes, reverse=True)  # mais recente primeiro
    assert len(set(nomes)) == len(nomes)
    # So meses com transacao aparecem.
    todos = {t["data"][:7] for t in todas_transacoes(cliente)}
    assert set(nomes) == todos


def test_meses_iguais_ao_resumo_classificado_com_neutras_e_estorno(cliente, config):
    _importar_exemplos(cliente)
    transacoes = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"]
    ia = ClassificadorFalso(respostas={t["descricao"]: t["categoria_esperada"] for t in transacoes})
    _classificar_tudo(config, ia)
    for t in todas_transacoes(cliente, estado="pendente_revisao"):
        if t["descricao"] == "ESTORNO COMPRA LOJA MODA ONLINE":  # estorno abate saidas
            compras = id_categoria(cliente, "Compras")
            r = cliente.patch(
                f"{V1}/transacoes/{t['id']}", json={"categoria_id": compras, "criar_regra": False}
            )
            assert r.status_code == 200

    meses = {m["mes"]: m for m in _conferir_contra_resumo(cliente)}
    # Meses com neutras: as neutras ficam fora de entradas/saidas como no /resumo.
    assert any(cliente.get(f"{V1}/resumo", params={"mes": m}).json()["neutras"] != 0 for m in meses)


def test_categoria_inativa_continua_contando(cliente):
    _importar_exemplos(cliente)
    alvo = todas_transacoes(cliente, sinal="debito")[0]
    mercado = id_categoria(cliente, "Mercado")
    r = cliente.patch(
        f"{V1}/transacoes/{alvo['id']}", json={"categoria_id": mercado, "criar_regra": False}
    )
    assert r.status_code == 200
    r = cliente.patch(f"{V1}/categorias/{mercado}", json={"ativa": False})
    assert r.status_code == 200, r.text
    _conferir_contra_resumo(cliente)


def test_meses_sem_parametros_extras_e_sem_texto_de_extrato(cliente):
    _importar_exemplos(cliente)
    corpo = cliente.get(f"{V1}/meses").text
    for t in todas_transacoes(cliente)[:20]:
        assert t["descricao"] not in corpo
