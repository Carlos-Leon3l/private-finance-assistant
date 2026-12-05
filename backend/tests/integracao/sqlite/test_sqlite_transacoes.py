"""Transacoes, importacoes e saldos no SQLite (RF-03, RF-04, RF-05.4, RF-10). Dados falsos."""

from datetime import date

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.transacao import Estado, Origem, Sinal, Transacao
from assistente.portas.repositorio import (
    MAX_POR_PAGINA,
    ContadoresImportacao,
    FiltroTransacoes,
    ImportacaoDuplicada,
    NaoEncontrado,
    NovaTransacao,
    ViolacaoIntegridade,
)


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


@pytest.fixture
def conta_id(banco) -> int:
    return banco.contas.obter_ou_criar_conta("0001", "55555-1", "Teste").id


def _importacao(banco, conta_id: int, hash_arquivo: str = "arq-1", formato: str = "ofx") -> int:
    return banco.importacoes.criar_importacao(conta_id, formato, hash_arquivo).id


def _nova(
    conta_id: int,
    importacao_id: int,
    chave: str,
    *,
    data: date = date(2026, 3, 10),
    valor: int = -1000,
    descricao: str = "LOJA FICTICIA",
    formato: str = "ofx",
) -> NovaTransacao:
    return NovaTransacao(
        conta_id=conta_id,
        importacao_id=importacao_id,
        formato=formato,
        data=data,
        descricao=descricao,
        descricao_hash=f"dh-{chave}",
        descricao_regra=descricao.upper(),
        valor_centavos=valor,
        hash_unico=f"hu-{chave}",
        fitid=chave if formato == "ofx" else None,
    )


def _categoria(banco, nome: str) -> int:
    return banco.categorias.obter_por_nome(nome).id


def test_inserir_se_nova_deduplica_por_hash(banco, conta_id):
    imp = _importacao(banco, conta_id)
    tid, nova = banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "a"))
    assert nova
    tid2, nova2 = banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "a", valor=-1))
    assert (tid2, nova2) == (tid, False)
    registro = banco.transacoes.obter(tid)
    assert registro.valor_centavos == -1000
    assert registro.estado is Estado.SEM_CATEGORIA
    assert registro.origem is None and registro.categoria_id is None
    assert registro.sinal is Sinal.DEBITO


def test_dinheiro_so_em_centavos_int(banco, conta_id):
    imp = _importacao(banco, conta_id)
    with pytest.raises(TypeError):
        banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "f", valor=10.5))
    with pytest.raises(TypeError):
        banco.saldos.inserir_saldo(conta_id, imp, date(2026, 3, 1), 1.0)


def test_repr_nao_expoe_valores(banco, conta_id):
    imp = _importacao(banco, conta_id)
    tid, _ = banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "r", valor=-98765))
    texto = repr(banco.transacoes.obter(tid)) + repr(_nova(conta_id, imp, "r", valor=-98765))
    assert "98765" not in texto and "LOJA" not in texto


def test_existe_em_outro_formato(banco, conta_id):
    imp = _importacao(banco, conta_id)
    banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "a", valor=-1234))
    dia = date(2026, 3, 10)
    assert banco.transacoes.existe_em_outro_formato(conta_id, dia, -1234, "csv")
    assert not banco.transacoes.existe_em_outro_formato(conta_id, dia, -1234, "ofx")
    assert not banco.transacoes.existe_em_outro_formato(conta_id, dia, -1235, "csv")
    assert not banco.transacoes.existe_em_outro_formato(conta_id, date(2026, 3, 11), -1234, "csv")


def test_importacao_hash_unico_e_contadores(banco, conta_id):
    imp = banco.importacoes.criar_importacao(conta_id, "ofx", "arq-x")
    assert imp.contadores == ContadoresImportacao()
    with pytest.raises(ImportacaoDuplicada):
        banco.importacoes.criar_importacao(conta_id, "ofx", "arq-x")
    contadores = ContadoresImportacao(10, 7, 3, 1, 2, 5)
    assert banco.importacoes.atualizar_contadores(imp.id, contadores).contadores == contadores
    assert banco.importacoes.buscar_importacao_por_hash("arq-x").contadores == contadores
    assert banco.importacoes.buscar_importacao_por_hash("nao-existe") is None
    with pytest.raises(NaoEncontrado):
        banco.importacoes.atualizar_contadores(9999, contadores)
    with pytest.raises(ValueError):
        banco.importacoes.criar_importacao(conta_id, "pdf", "arq-y")


def test_importacao_atomica(banco, conta_id):
    with pytest.raises(RuntimeError), banco.transacao():
        imp = _importacao(banco, conta_id, "arq-atomico")
        banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "a"))
        raise RuntimeError("arquivo corrompido")
    assert banco.importacoes.listar_importacoes() == []
    assert banco.transacoes.listar(FiltroTransacoes())[1] == 0


def _popular(banco, conta_id):
    imp = _importacao(banco, conta_id)
    t = banco.transacoes
    ids = {
        "mar_debito": t.inserir_se_nova(
            _nova(conta_id, imp, "1", data=date(2026, 3, 5), valor=-100, descricao="Pão de Açúcar")
        )[0],
        "mar_credito": t.inserir_se_nova(
            _nova(conta_id, imp, "2", data=date(2026, 3, 20), valor=5000, descricao="SALARIO 100%")
        )[0],
        "abr_debito": t.inserir_se_nova(
            _nova(conta_id, imp, "3", data=date(2026, 4, 1), valor=-300, descricao="POSTO_X")
        )[0],
        "fev_debito": t.inserir_se_nova(
            _nova(conta_id, imp, "4", data=date(2026, 2, 28), valor=-50, descricao="POSTOAX")
        )[0],
    }
    return ids


def test_listar_filtros(banco, conta_id):
    ids = _popular(banco, conta_id)
    mercado = _categoria(banco, "Mercado")
    banco.transacoes.atualizar_categoria(
        ids["mar_debito"], mercado, Origem.USUARIO, Estado.CLASSIFICADA
    )

    def listar(**kw):
        itens, total = banco.transacoes.listar(FiltroTransacoes(**kw))
        assert total == len(itens)
        return [i.id for i in itens]

    assert listar(mes="2026-03") == [ids["mar_credito"], ids["mar_debito"]]
    assert listar(mes="2026-02") == [ids["fev_debito"]]
    assert listar(categoria_id=mercado) == [ids["mar_debito"]]
    assert listar(estado=Estado.CLASSIFICADA) == [ids["mar_debito"]]
    assert set(listar(estado=Estado.SEM_CATEGORIA)) == {
        ids["mar_credito"],
        ids["abr_debito"],
        ids["fev_debito"],
    }
    assert listar(sinal=Sinal.CREDITO) == [ids["mar_credito"]]
    assert len(listar(sinal=Sinal.DEBITO)) == 3
    # Busca ignora maiusculas e acentos.
    assert listar(busca="pao de acucar") == [ids["mar_debito"]]
    # Curingas do LIKE sao literais.
    assert listar(busca="100%") == [ids["mar_credito"]]
    assert listar(busca="posto_x") == [ids["abr_debito"]]
    assert listar(busca="   ") == listar()
    assert listar(mes="2026-03", sinal=Sinal.DEBITO, busca="acucar") == [ids["mar_debito"]]
    assert listar(conta_id=conta_id + 1) == []


def test_listar_filtro_possivel_duplicata(banco, conta_id):
    from dataclasses import replace

    imp = _importacao(banco, conta_id)
    normal = banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "n1"))[0]
    suspeita = banco.transacoes.inserir_se_nova(
        replace(_nova(conta_id, imp, "d1"), possivel_duplicata=True)
    )[0]
    fora_do_mes = banco.transacoes.inserir_se_nova(
        replace(_nova(conta_id, imp, "d2", data=date(2026, 4, 2)), possivel_duplicata=True)
    )[0]

    def listar(**kw):
        itens, total = banco.transacoes.listar(FiltroTransacoes(**kw))
        assert total == len(itens)
        return {i.id for i in itens}

    assert listar(possivel_duplicata=True) == {suspeita, fora_do_mes}
    assert listar(possivel_duplicata=False) == {normal}
    assert listar() == {normal, suspeita, fora_do_mes}
    executadas: list[str] = []
    banco.conexao.set_trace_callback(executadas.append)
    try:
        assert listar(mes="2026-03", possivel_duplicata=True) == {suspeita}
    finally:
        banco.conexao.set_trace_callback(None)
    consulta_select = next(s for s in executadas if "ORDER BY data DESC" in s)
    plano = " ".join(
        str(linha[-1]) for linha in banco.conexao.execute(f"EXPLAIN QUERY PLAN {consulta_select}")
    )
    assert "idx_transacoes_possivel_duplicata" in plano


def test_listar_ordem_e_paginacao(banco, conta_id):
    imp = _importacao(banco, conta_id)
    for i in range(25):
        banco.transacoes.inserir_se_nova(
            _nova(conta_id, imp, f"p{i}", data=date(2026, 1, 1 + i), valor=-(i + 1))
        )
    pagina1, total = banco.transacoes.listar(FiltroTransacoes(pagina=1, por_pagina=10))
    pagina3, _ = banco.transacoes.listar(FiltroTransacoes(pagina=3, por_pagina=10))
    pagina4, total4 = banco.transacoes.listar(FiltroTransacoes(pagina=4, por_pagina=10))
    assert total == total4 == 25
    assert len(pagina1) == 10 and len(pagina3) == 5 and pagina4 == []
    datas = [t.data for t in pagina1]
    assert datas == sorted(datas, reverse=True)
    assert pagina1[0].data == date(2026, 1, 25)
    assert pagina3[-1].data == date(2026, 1, 1)


@pytest.mark.parametrize(
    "kwargs",
    [
        {"por_pagina": MAX_POR_PAGINA + 1},
        {"por_pagina": 0},
        {"pagina": 0},
        {"mes": "2026-13"},
        {"mes": "26-01"},
    ],
)
def test_filtro_invalido(kwargs):
    with pytest.raises(ValueError):
        FiltroTransacoes(**kwargs)


def test_atualizacao_condicional_nao_sobrescreve_regra_nem_usuario(banco, conta_id):
    imp = _importacao(banco, conta_id)
    t = banco.transacoes
    por_regra, _ = t.inserir_se_nova(_nova(conta_id, imp, "r"))
    por_usuario, _ = t.inserir_se_nova(_nova(conta_id, imp, "u"))
    livre, _ = t.inserir_se_nova(_nova(conta_id, imp, "l"))
    mercado = _categoria(banco, "Mercado")
    lazer = _categoria(banco, "Lazer")

    assert t.atualizar_categoria_se_nao_usuario(
        por_regra, mercado, Origem.REGRA, Estado.CLASSIFICADA
    )
    assert t.atualizar_categoria(por_usuario, mercado, Origem.USUARIO, Estado.CLASSIFICADA)

    for tid in (por_regra, por_usuario):
        assert not t.atualizar_categoria_condicional(
            tid, lazer, Origem.IA, Estado.CLASSIFICADA, confianca=0.9
        )
        registro = t.obter(tid)
        assert registro.categoria_id == mercado and registro.origem is not Origem.IA

    assert t.atualizar_categoria_condicional(
        livre, lazer, Origem.IA, Estado.CLASSIFICADA, confianca=0.9
    )
    registro = t.obter(livre)
    assert (registro.categoria_id, registro.origem, registro.confianca) == (lazer, Origem.IA, 0.9)

    # Regra pode sobrescrever IA/regra, nunca usuario.
    assert t.atualizar_categoria_se_nao_usuario(livre, mercado, Origem.REGRA, Estado.CLASSIFICADA)
    assert not t.atualizar_categoria_se_nao_usuario(
        por_usuario, lazer, Origem.REGRA, Estado.CLASSIFICADA
    )
    assert t.obter(por_usuario).categoria_id == mercado


def test_pendente_revisao_guarda_sugestao_sem_origem(banco, conta_id):
    imp = _importacao(banco, conta_id)
    tid, _ = banco.transacoes.inserir_se_nova(_nova(conta_id, imp, "s"))
    lazer = _categoria(banco, "Lazer")
    assert banco.transacoes.atualizar_categoria_condicional(
        tid, None, None, Estado.PENDENTE_REVISAO, confianca=0.4, sugestao_categoria_id=lazer
    )
    registro = banco.transacoes.obter(tid)
    assert registro.estado is Estado.PENDENTE_REVISAO
    assert registro.origem is None and registro.categoria_id is None
    assert registro.sugestao_categoria_id == lazer
    with pytest.raises(ValueError):
        banco.transacoes.atualizar_categoria_condicional(
            tid, lazer, Origem.IA, Estado.CLASSIFICADA, confianca=1.5
        )


def test_transacoes_do_mes_e_por_ids(banco, conta_id):
    ids = _popular(banco, conta_id)
    do_mes = banco.transacoes.transacoes_do_mes("2026-03")
    assert all(isinstance(t, Transacao) for t in do_mes)
    assert {t.id for t in do_mes} == {ids["mar_debito"], ids["mar_credito"]}
    assert banco.transacoes.transacoes_do_mes("2025-12") == []
    registros = banco.transacoes.por_ids([ids["abr_debito"], ids["fev_debito"], 9999])
    assert [r.id for r in registros] == sorted([ids["abr_debito"], ids["fev_debito"]])
    with pytest.raises(ValueError):
        banco.transacoes.transacoes_do_mes("2026-3")


def test_ids_para_regra_respeita_sinal_e_usuario(banco, conta_id):
    imp = _importacao(banco, conta_id)
    t = banco.transacoes
    debito, _ = t.inserir_se_nova(_nova(conta_id, imp, "d", descricao="PIX MERCADO BOM"))
    credito, _ = t.inserir_se_nova(_nova(conta_id, imp, "c", valor=100, descricao="MERCADO BOM"))
    manual, _ = t.inserir_se_nova(_nova(conta_id, imp, "m", descricao="MERCADO BOM 2"))
    t.atualizar_categoria(manual, _categoria(banco, "Lazer"), Origem.USUARIO, Estado.CLASSIFICADA)
    assert t.ids_para_regra("MERCADO BOM", Sinal.DEBITO) == [debito]
    assert t.ids_para_regra("MERCADO BOM", Sinal.CREDITO) == [credito]
    assert t.ids_por_estado([Estado.SEM_CATEGORIA]) == [debito, credito]


def test_excluir_importacao_mantem_transacoes_de_outra(banco, conta_id):
    a = _importacao(banco, conta_id, "arq-a")
    so_a, _ = banco.transacoes.inserir_se_nova(_nova(conta_id, a, "1"))
    ambas, _ = banco.transacoes.inserir_se_nova(_nova(conta_id, a, "2"))
    banco.importacoes.vincular(a, so_a)
    banco.importacoes.vincular(a, ambas)
    banco.saldos.inserir_saldo(conta_id, a, date(2026, 3, 31), 10000)

    b = _importacao(banco, conta_id, "arq-b")
    tid, nova = banco.transacoes.inserir_se_nova(_nova(conta_id, b, "2"))
    assert (tid, nova) == (ambas, False)
    banco.importacoes.vincular(b, ambas)
    banco.importacoes.vincular(b, ambas)  # idempotente
    banco.fila.enfileirar_lote([so_a])

    assert banco.importacoes.excluir_importacao(a) == 1
    assert banco.transacoes.obter(so_a) is None
    assert banco.transacoes.obter(ambas).importacao_id == b
    assert banco.importacoes.obter_importacao(a) is None
    assert banco.saldos.ultimo_saldo_ate(conta_id, date(2026, 12, 31)) is None
    assert banco.fila.listar_tarefas() == []  # tarefa vazia removida
    with pytest.raises(NaoEncontrado):
        banco.importacoes.excluir_importacao(a)

    # Desfazer e reimportar recria as mesmas transacoes.
    a2 = _importacao(banco, conta_id, "arq-a")
    _, nova = banco.transacoes.inserir_se_nova(_nova(conta_id, a2, "1"))
    assert nova


def test_ultimo_saldo_ate(banco, conta_id):
    imp = _importacao(banco, conta_id)
    banco.saldos.inserir_saldo(conta_id, imp, date(2026, 2, 28), 1000)
    banco.saldos.inserir_saldo(conta_id, imp, date(2026, 3, 31), 2000)
    assert banco.saldos.ultimo_saldo_ate(conta_id, date(2026, 2, 1)) is None
    assert banco.saldos.ultimo_saldo_ate(conta_id, date(2026, 3, 30)).valor_centavos == 1000
    assert banco.saldos.ultimo_saldo_ate(conta_id, date(2026, 3, 31)).valor_centavos == 2000
    with pytest.raises(NaoEncontrado):
        banco.saldos.inserir_saldo(9999, imp, date(2026, 3, 1), 1)


def test_violacao_de_check_nao_vira_nao_encontrado(banco, conta_id):
    imp = banco.importacoes.criar_importacao(conta_id, "ofx", "arq-check")
    with pytest.raises(ViolacaoIntegridade) as erro:
        banco.importacoes.atualizar_contadores(imp.id, ContadoresImportacao(total=-98765))
    assert not isinstance(erro.value, NaoEncontrado)
    assert "98765" not in str(erro.value)
    with pytest.raises(ViolacaoIntegridade):
        banco.importacoes.criar_importacao(
            conta_id, "ofx", "arq-check-2", ContadoresImportacao(novas=-1)
        )
    with pytest.raises(NaoEncontrado):
        banco.importacoes.criar_importacao(9999, "ofx", "arq-check-3")
