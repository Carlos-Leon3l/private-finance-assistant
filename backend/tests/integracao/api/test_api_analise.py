"""GET /analise (RF-01/02/04/07): contrato, erros 422 e igualdade com /resumo."""

import calendar
import hashlib
from datetime import date

import pytest
from apoio_api import V1, assert_problema, enviar_ofx, id_categoria

from assistente.adaptadores.sqlite import abrir_banco
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.repositorio import NovaTransacao

CHAVES_RAIZ = {
    "de",
    "ate",
    "meses",
    "categorias",
    "celulas",
    "sem_categoria",
    "totais",
    "comparativo",
    "orcamentos",
    "insights",
    "recorrentes",
}


def _semear(config, lancamentos):
    """lancamentos: (data, descricao, valor, nome_categoria|None); insere direto no banco."""
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        with banco.transacao():
            conta = banco.contas.obter_ou_criar_conta("", None, "Falsa")
            imp = banco.importacoes.criar_importacao(conta.id, "csv", "b" * 64)
            for i, (dia, descricao, valor, nome) in enumerate(lancamentos):
                tid, _ = banco.transacoes.inserir_se_nova(
                    NovaTransacao(
                        conta_id=conta.id,
                        importacao_id=imp.id,
                        formato="csv",
                        data=dia,
                        descricao=descricao,
                        descricao_hash=normalizar_para_hash_v1(descricao),
                        descricao_regra=normalizar_para_regra(descricao),
                        valor_centavos=valor,
                        hash_unico=hashlib.sha256(f"api|{i}".encode()).hexdigest(),
                    )
                )
                if nome:
                    banco.transacoes.atualizar_categoria(
                        tid, banco.categorias.obter_por_nome(nome).id, Origem.USUARIO,
                        Estado.CLASSIFICADA,
                    )  # fmt: skip
    finally:
        banco.fechar()


def _analise(cliente, de, ate):
    return cliente.get(f"{V1}/analise", params={"de": de, "ate": ate})


def test_contrato_e_tipos(cliente, config):
    _semear(
        config,
        [
            (date(2026, 5, 2), "MERCADO FALSO", -15000, "Mercado"),
            (date(2026, 5, 3), "SALARIO", 100000, "Salário e Renda"),
            (date(2026, 5, 4), "APLICACAO", -50000, "Investimentos"),
            (date(2026, 5, 5), "RESGATE", 20000, "Investimentos"),
        ],
    )
    r = _analise(cliente, "2026-05-01", "2026-05-31")
    assert r.status_code == 200, r.text
    corpo = r.json()
    assert set(corpo) == CHAVES_RAIZ
    assert corpo["totais"] == {
        "entradas": 100000,
        "saidas": 15000,
        "saldo": 85000,
        "investido": {"aplicado": 50000, "resgatado": 20000, "liquido": 30000},
    }
    (mes,) = corpo["meses"]
    assert set(mes) == {
        "mes", "entradas", "saidas", "saldo", "neutras", "investido_liquido", "quantidade",
        "parcial", "sem_extrato",
    }  # fmt: skip
    assert mes["investido_liquido"] == 30000 and mes["neutras"] == -30000
    assert all(isinstance(c["total_centavos"], int) for c in corpo["celulas"])
    assert corpo["comparativo"] is None
    assert any(i["tipo"] == "maiores_gastos" for i in corpo["insights"])
    mercado = next(c for c in corpo["categorias"] if c["nome"] == "Mercado")
    assert mercado["percentual"] == "100.00"  # decimal como texto (padrao do ResumoDto)


def test_mes_cheio_igual_a_resumo(cliente, config):
    assert enviar_ofx(cliente).status_code == 201
    mes = cliente.get(f"{V1}/meses").json()[0]["mes"]
    ano, numero = int(mes[:4]), int(mes[5:])
    de, ate = f"{mes}-01", f"{mes}-{calendar.monthrange(ano, numero)[1]:02d}"
    corpo = _analise(cliente, de, ate).json()
    resumo = cliente.get(f"{V1}/resumo", params={"mes": mes}).json()
    assert corpo["totais"]["entradas"] == resumo["entradas"]
    assert corpo["totais"]["saidas"] == resumo["saidas"]
    assert corpo["totais"]["saldo"] == resumo["saldo_mes"]
    assert corpo["categorias"] == resumo["por_categoria"]
    assert corpo["sem_categoria"] == resumo["sem_categoria"]


def test_igual_a_resumo_apos_categorizar(cliente, config):
    mercado = id_categoria(cliente, "Mercado")
    _semear(
        config,
        [
            (date(2026, 10, 2), "A", -100, "Mercado"),
            (date(2026, 10, 3), "B", 300, "Salário e Renda"),
            (date(2026, 10, 4), "C", -40, None),
            (date(2026, 10, 31), "D", 5, "Mercado"),
        ],
    )
    corpo = _analise(cliente, "2026-10-01", "2026-10-31").json()
    resumo = cliente.get(f"{V1}/resumo", params={"mes": "2026-10"}).json()
    assert corpo["categorias"] == resumo["por_categoria"]
    assert corpo["totais"]["saldo"] == resumo["saldo_mes"]
    assert [c for c in corpo["celulas"] if c["categoria_id"] == mercado][0]["total_centavos"] == 95


def test_meses_lacuna_e_parcial(cliente, config):
    _semear(config, [(date(2026, 1, 15), "A", -100, "Mercado"), (date(2026, 3, 5), "B", -50, None)])
    corpo = _analise(cliente, "2026-01-10", "2026-03-20").json()
    assert [(m["mes"], m["sem_extrato"], m["parcial"]) for m in corpo["meses"]] == [
        ("2026-01", False, True),
        ("2026-02", True, False),
        ("2026-03", False, True),
    ]


@pytest.mark.parametrize(
    "params",
    [
        {},
        {"de": "2026-01-01"},
        {"de": "2026-02-30", "ate": "2026-03-01"},
        {"de": "ontem", "ate": "2026-03-01"},
        {"de": "2026-03-02", "ate": "2026-03-01"},  # invertido
        {"de": "2024-01-01", "ate": "2026-01-01"},  # > 24 meses
    ],
)
def test_422_sem_ecoar_o_valor(cliente, params):
    r = cliente.get(f"{V1}/analise", params=params)
    corpo = assert_problema(r, 422)
    for valor in params.values():
        assert valor not in r.text.replace(corpo["detail"], "")


def test_limite_de_731_dias_inclusivo(cliente):
    assert _analise(cliente, "2025-01-01", "2026-12-31").status_code == 200  # 730 dias
    assert _analise(cliente, "2025-01-01", "2027-01-01").status_code == 200  # 731
    assert _analise(cliente, "2025-01-01", "2027-01-02").status_code == 422  # 732


def test_periodo_sem_dados_tem_todos_os_meses_vazios(cliente):
    corpo = _analise(cliente, "2026-01-01", "2026-03-31").json()
    assert len(corpo["meses"]) == 3 and all(m["sem_extrato"] for m in corpo["meses"])
    assert corpo["celulas"] == [] and corpo["insights"] == [] and corpo["comparativo"] is None


def test_orcamentos_e_insight_de_meta(cliente, config):
    mercado = id_categoria(cliente, "Mercado")
    meta = cliente.put(f"{V1}/orcamentos/{mercado}", json={"limite_centavos": 10000})
    assert meta.status_code == 200
    _semear(config, [(date(2026, 5, 2), "A", -9000, "Mercado")])
    corpo = _analise(cliente, "2026-05-01", "2026-05-31").json()
    assert corpo["orcamentos"] == [
        {
            "categoria_id": mercado,
            "limite_periodo": 10000,
            "gasto": 9000,
            "restante_centavos": 1000,
            "percentual": "90.00",
            "situacao": "atencao",
        }
    ]
    meta = [i for i in corpo["insights"] if i["tipo"] == "meta_em_atencao"]
    assert meta and meta[0]["categoria_id"] == mercado and meta[0]["valor_centavos"] == 9000


def test_recorrentes_total_mensal_somado_no_backend(cliente, config):
    lancamentos = []
    for mes, valor in ((2, 5000), (3, 5100), (4, 4950), (5, 5000)):
        lancamentos.append((date(2026, mes, 12), "Assinatura Streaming", -valor, "Assinaturas"))
        lancamentos.append((date(2026, mes, 15), "Academia", -valor * 2, "Saúde"))
    _semear(config, lancamentos)
    corpo = _analise(cliente, "2026-05-01", "2026-05-31").json()
    assert corpo["recorrentes"] == {"quantidade": 2, "total_mensal_centavos": 15000}
    vazio = _analise(cliente, "2026-01-01", "2026-01-31").json()
    assert vazio["recorrentes"] == {"quantidade": 0, "total_mensal_centavos": 0}


def test_descricoes_nao_vazam_nos_logs(cliente, config, caplog):
    _semear(config, [(date(2026, 5, 2), "DESCRICAO SECRETA UNICA", -9000, "Mercado")])
    with caplog.at_level("DEBUG"):
        corpo = _analise(cliente, "2026-05-01", "2026-05-31").json()
        _analise(cliente, "2026-05-31", "2026-05-01")  # erro
    assert any(i["tipo"] == "maiores_gastos" for i in corpo["insights"])
    assert "DESCRICAO SECRETA" not in caplog.text


def test_mes_cheio_dos_exemplos_igual_a_resumo_em_todos_os_meses(cliente):
    assert enviar_ofx(cliente).status_code == 201
    for item in cliente.get(f"{V1}/meses").json():
        mes = item["mes"]
        ano, numero = int(mes[:4]), int(mes[5:])
        ultimo = calendar.monthrange(ano, numero)[1]
        corpo = _analise(cliente, f"{mes}-01", f"{mes}-{ultimo:02d}").json()
        resumo = cliente.get(f"{V1}/resumo", params={"mes": mes}).json()
        assert corpo["totais"]["entradas"] == resumo["entradas"]
        assert corpo["totais"]["saidas"] == resumo["saidas"]
        assert corpo["totais"]["saldo"] == resumo["saldo_mes"]
        assert corpo["categorias"] == resumo["por_categoria"]
        assert corpo["sem_categoria"] == resumo["sem_categoria"]
