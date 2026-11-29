"""`calcular_totais` (somas por categoria/sinal) == campos homonimos de `calcular_resumo`."""

import random
from datetime import date

import pytest

from assistente.dominio.categoria import Categoria, TipoCategoria
from assistente.dominio.metricas import AgregadoMes, calcular_resumo, calcular_totais
from assistente.dominio.transacao import Sinal, Transacao

CATEGORIAS = {
    1: Categoria(id=1, nome="Mercado", tipo=TipoCategoria.SAIDA),
    2: Categoria(id=2, nome="Salario", tipo=TipoCategoria.ENTRADA),
    3: Categoria(id=3, nome="Transferencias", tipo=TipoCategoria.NEUTRA),
}


def _agregar(transacoes):
    somas: dict[tuple, list[int]] = {}
    for t in transacoes:
        chave = (t.categoria_id, t.sinal)
        soma = somas.setdefault(chave, [0, 0])
        soma[0] += t.valor_centavos
        soma[1] += 1
    return [AgregadoMes(c, s, v, q) for (c, s), (v, q) in somas.items()]


@pytest.mark.parametrize("semente", range(30))
def test_totais_iguais_ao_resumo(semente):
    sorteio = random.Random(semente)
    transacoes = [
        Transacao(
            id=i,
            conta_id=1,
            data=date(2026, 5, 1 + i % 28),
            descricao="LOJA FALSA",
            valor_centavos=sorteio.choice([0, sorteio.randint(-90000, 90000)]),
            categoria_id=sorteio.choice([None, 1, 2, 3]),
        )
        for i in range(sorteio.randint(0, 60))
    ]
    resumo = calcular_resumo(transacoes, CATEGORIAS, "2026-05")
    totais = calcular_totais(_agregar(transacoes), CATEGORIAS)
    assert (totais.entradas, totais.saidas, totais.saldo_mes, totais.no_vermelho) == (
        resumo.entradas,
        resumo.saidas,
        resumo.saldo_mes,
        resumo.no_vermelho,
    )
    assert totais.neutras == resumo.neutras
    assert all(isinstance(v, int) for v in (totais.entradas, totais.saidas, totais.neutras))


def test_estorno_abate_saidas_e_neutra_fica_fora():
    transacoes = [
        Transacao(1, 1, date(2026, 5, 2), "COMPRA", -10000, categoria_id=1),
        Transacao(2, 1, date(2026, 5, 3), "ESTORNO", 2500, categoria_id=1),
        Transacao(3, 1, date(2026, 5, 4), "TRANSF", -50000, categoria_id=3),
        Transacao(4, 1, date(2026, 5, 5), "PIX RECEBIDO", 4000),
    ]
    totais = calcular_totais(_agregar(transacoes), CATEGORIAS)
    assert (totais.entradas, totais.saidas, totais.neutras) == (4000, 7500, -50000)
    assert totais.no_vermelho is True and totais.saldo_mes == -3500


def test_categoria_desconhecida():
    with pytest.raises(ValueError):
        calcular_totais([AgregadoMes(99, Sinal.CREDITO, 1, 1)], {})
