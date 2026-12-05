"""Caso de uso `analisar` (RF-01/02/04/07) sobre SQLite temporario. Somente dados falsos."""

import hashlib
from datetime import date
from decimal import Decimal

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.analise import analisar
from assistente.aplicacao.resumo import resumo_do_mes
from assistente.dominio.analise import PeriodoInvalido
from assistente.dominio.insights import TipoInsight
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.repositorio import NovaTransacao


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "analise.db", segredo="segredo-de-teste", usuario_id=1)
    yield b
    b.fechar()


class Semeador:
    def __init__(self, banco):
        self.banco = banco
        with banco.transacao():
            self.conta = banco.contas.obter_ou_criar_conta("", None, "Falsa")
            self.imp = banco.importacoes.criar_importacao(self.conta.id, "csv", "a" * 64)
        self.n = 0

    def cat(self, nome):
        return self.banco.categorias.obter_por_nome(nome).id

    def add(self, dia, descricao, valor, categoria=None):
        self.n += 1
        with self.banco.transacao():
            tid, _ = self.banco.transacoes.inserir_se_nova(
                NovaTransacao(
                    conta_id=self.conta.id,
                    importacao_id=self.imp.id,
                    formato="csv",
                    data=dia,
                    descricao=descricao,
                    descricao_hash=normalizar_para_hash_v1(descricao),
                    descricao_regra=normalizar_para_regra(descricao),
                    valor_centavos=valor,
                    hash_unico=hashlib.sha256(f"s|{self.n}".encode()).hexdigest(),
                )
            )
            if categoria is not None:
                self.banco.transacoes.atualizar_categoria(
                    tid, self.cat(categoria), Origem.USUARIO, Estado.CLASSIFICADA
                )
        return tid


@pytest.fixture
def sem(banco):
    return Semeador(banco)


def test_periodo_invalido_levanta_sem_dados_na_mensagem(banco):
    with pytest.raises(PeriodoInvalido):
        analisar(banco, date(2026, 2, 1), date(2026, 1, 1))
    with pytest.raises(PeriodoInvalido):
        analisar(banco, date(2024, 1, 1), date(2026, 1, 1))


def test_banco_vazio(banco):
    r = analisar(banco, date(2026, 1, 1), date(2026, 3, 31))
    assert [m.sem_extrato for m in r.cubo.meses] == [True, True, True]
    assert r.comparativo is None and r.insights == ()
    assert r.cubo.totais.saldo == 0


def test_mes_cheio_bate_com_resumo(sem, banco):
    sem.add(date(2026, 5, 2), "MERCADO FALSO", -15000, "Mercado")
    sem.add(date(2026, 5, 3), "ESTORNO MERCADO", 2000, "Mercado")
    sem.add(date(2026, 5, 5), "SALARIO FALSO", 400000, "Salário e Renda")
    sem.add(date(2026, 5, 6), "TRANSFERENCIA", -5000, "Transferências entre Contas")
    sem.add(date(2026, 5, 7), "PIX SEM CATEGORIA", -1234)
    sem.add(date(2026, 5, 8), "PIX RECEBIDO", 777)
    sem.add(date(2026, 4, 30), "ABRIL FORA", -999, "Mercado")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    res = resumo_do_mes(banco, "2026-05").resumo
    assert (r.cubo.totais.entradas, r.cubo.totais.saidas, r.cubo.totais.saldo) == (
        res.entradas,
        res.saidas,
        res.saldo_mes,
    )
    assert r.cubo.meses[0].neutras == res.neutras
    assert [
        (c.categoria_id, c.total_centavos, c.percentual, c.quantidade) for c in r.cubo.categorias
    ] == [(c.categoria_id, c.total_centavos, c.percentual, c.quantidade) for c in res.por_categoria]
    assert r.cubo.sem_categoria.quantidade == res.sem_categoria.quantidade
    # propriedade: celulas somam os totais do mes
    saidas = sum(c.total_centavos for c in r.cubo.celulas if c.tipo.value == "saida")
    assert saidas == r.cubo.meses[0].saidas


def test_intervalo_filtra_por_data_e_marca_parcial(sem, banco):
    sem.add(date(2026, 1, 9), "ANTES", -100, "Mercado")
    sem.add(date(2026, 1, 10), "INICIO", -200, "Mercado")
    sem.add(date(2026, 3, 31), "FIM", -400, "Mercado")
    sem.add(date(2026, 3, 31), "FIM2", -800, "Mercado")
    sem.add(date(2026, 4, 1), "DEPOIS", -1600, "Mercado")
    r = analisar(banco, date(2026, 1, 10), date(2026, 3, 31))
    assert [m.mes for m in r.cubo.meses] == ["2026-01", "2026-02", "2026-03"]
    assert [m.saidas for m in r.cubo.meses] == [200, 0, 1200]
    assert [(m.parcial, m.sem_extrato) for m in r.cubo.meses] == [
        (True, False),
        (False, True),
        (True, False),  # primeira data do mes em 31/03: regra de /meses
    ]
    assert r.cubo.totais.saidas == 1400


def test_investido_com_resgate_nao_altera_saldo(sem, banco):
    sem.add(date(2026, 5, 3), "APLICACAO FALSA", -50000, "Investimentos")
    sem.add(date(2026, 5, 20), "RESGATE FALSO", 20000, "Investimentos")
    sem.add(date(2026, 5, 4), "SALARIO", 100000, "Salário e Renda")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    inv = r.cubo.totais.investido
    assert (inv.aplicado, inv.resgatado, inv.liquido) == (50000, 20000, 30000)
    assert r.cubo.totais.saldo == 100000
    assert r.cubo.meses[0].investido_liquido == 30000


def test_categoria_marcada_como_investimento_conta(sem, banco):
    previdencia = banco.categorias.criar(
        "Previdência Falsa", banco.categorias.obter_por_nome("Investimentos").tipo
    )
    banco.categorias.definir_investimento(previdencia.id, True)
    sem.add(date(2026, 5, 3), "PGBL FALSO", -7000, "Previdência Falsa")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    assert r.cubo.totais.investido.aplicado == 7000


def test_comparativo_mes_cheio_usa_mes_anterior(sem, banco):
    sem.add(date(2026, 4, 10), "ABRIL", -10000, "Mercado")
    sem.add(date(2026, 4, 11), "ABRIL RENDA", 50000, "Salário e Renda")
    sem.add(date(2026, 5, 10), "MAIO", -30000, "Mercado")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    c = r.comparativo
    assert (c.de, c.ate) == (date(2026, 4, 1), date(2026, 4, 30))
    assert (c.totais.entradas, c.totais.saidas, c.totais.saldo) == (50000, 10000, 40000)


def test_comparativo_intervalo_livre_usa_mesmo_numero_de_dias(sem, banco):
    sem.add(date(2026, 5, 5), "ANTERIOR", -10000, "Mercado")
    sem.add(date(2026, 5, 15), "ATUAL", -30000, "Mercado")
    r = analisar(banco, date(2026, 5, 11), date(2026, 5, 20))
    assert (r.comparativo.de, r.comparativo.ate) == (date(2026, 5, 1), date(2026, 5, 10))
    assert r.comparativo.totais.saidas == 10000


def test_comparativo_none_sem_lancamentos_no_periodo_anterior(sem, banco):
    sem.add(date(2026, 5, 15), "ATUAL", -30000, "Mercado")
    assert analisar(banco, date(2026, 5, 1), date(2026, 5, 31)).comparativo is None


def test_orcamentos_e_insights_de_meta(sem, banco):
    mercado, lazer = sem.cat("Mercado"), sem.cat("Lazer")
    banco.orcamentos.definir(mercado, 30000)
    banco.orcamentos.definir(lazer, 30000)
    sem.add(date(2026, 4, 5), "MERCADO", -26000, "Mercado")  # 86,67% -> atencao
    sem.add(date(2026, 4, 6), "LAZER", -40000, "Lazer")  # estourou
    r = analisar(banco, date(2026, 4, 1), date(2026, 4, 30))
    por = {o.categoria_id: o for o in r.cubo.orcamentos}
    assert por[mercado].situacao == "atencao" and por[mercado].percentual == Decimal("86.67")
    assert por[lazer].situacao == "estourou"
    tipos = [(i.tipo, i.categoria_id) for i in r.insights if "meta" in i.tipo]
    assert tipos == [
        (TipoInsight.META_ESTOURADA, lazer),
        (TipoInsight.META_EM_ATENCAO, mercado),
    ]
    # meta de categoria sem gasto no periodo aparece como ok
    banco.orcamentos.definir(sem.cat("Transporte"), 1000)
    r = analisar(banco, date(2026, 4, 1), date(2026, 4, 30))
    transporte = sem.cat("Transporte")
    assert any(o.categoria_id == transporte and o.situacao == "ok" for o in r.cubo.orcamentos)


def test_insight_categoria_acima_da_media(sem, banco):
    mercado, lazer = sem.cat("Mercado"), sem.cat("Lazer")
    for mes in (2, 3, 4):
        sem.add(date(2026, mes, 10), "MERCADO", -20000, "Mercado")
        sem.add(date(2026, mes, 11), "LAZER", -10000, "Lazer")
    sem.add(date(2026, 5, 10), "MERCADO", -40000, "Mercado")  # +100%
    sem.add(date(2026, 5, 11), "LAZER", -10500, "Lazer")  # +5%: nao
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    acima = [i for i in r.insights if i.tipo is TipoInsight.CATEGORIA_ACIMA_MEDIA]
    assert [(i.categoria_id, i.valor_centavos, i.referencia_centavos) for i in acima] == [
        (mercado, 40000, 20000)
    ]
    assert acima[0].variacao == Decimal("100.00")
    assert lazer not in [i.categoria_id for i in acima]


def test_maiores_gastos_so_gasto_real(sem, banco):
    ids = [sem.add(date(2026, 5, d), f"COMPRA {d}", -d * 1000, "Mercado") for d in range(1, 8)]
    sem.add(date(2026, 5, 9), "APLICACAO", -999999, "Investimentos")  # neutra: fora
    sem.add(date(2026, 5, 9), "CREDITO", 999999, "Salário e Renda")
    sem.add(date(2026, 5, 20), "SEM CATEGORIA", -500)  # entra se estiver entre as 5 maiores
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    (mg,) = [i for i in r.insights if i.tipo is TipoInsight.MAIORES_GASTOS]
    assert [x.transacao_id for x in mg.itens] == ids[::-1][:5]
    assert mg.itens[0].descricao == "COMPRA 7" and mg.itens[0].valor_centavos == 7000


def test_recorrente_via_banco(sem, banco):
    for mes, valor in ((2, 5000), (3, 5100), (4, 4950), (5, 5000)):
        sem.add(date(2026, mes, 12), "Assinatura  Streaming", -valor, "Assinaturas")
    sem.add(date(2026, 5, 13), "UNICA", -777, "Mercado")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    rec = [i for i in r.insights if i.tipo is TipoInsight.RECORRENTE]
    assert len(rec) == 1 and rec[0].valor_centavos == 5000 and len(rec[0].transacao_ids) == 4


def test_nao_recorrente_com_apenas_dois_meses(sem, banco):
    sem.add(date(2026, 4, 12), "ASSINATURA", -5000, "Assinaturas")
    sem.add(date(2026, 5, 12), "ASSINATURA", -5000, "Assinaturas")
    r = analisar(banco, date(2026, 5, 1), date(2026, 5, 31))
    assert not [i for i in r.insights if i.tipo is TipoInsight.RECORRENTE]
