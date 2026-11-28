"""Fumaca com a IA local real (manual): `pytest -m ia_local tests/fumaca -q -s`.

Usa somente as transacoes FALSAS de `exemplos/esperado.json`. A taxa de acerto e
informativa; o teste exige apenas que >= 90% dos itens voltem em JSON valido.
"""

import json
import time
from collections import Counter
from pathlib import Path

import pytest

from assistente.adaptadores.ia.lmstudio import ClassificadorLMStudio
from assistente.config import carregar_config
from assistente.dominio.categoria import CATEGORIAS_PADRAO, TipoCategoria
from assistente.dominio.transacao import Sinal
from assistente.portas.ia import ErroIA, ItemClassificacao

pytestmark = pytest.mark.ia_local

ESPERADO = Path(__file__).resolve().parents[2] / "exemplos" / "esperado.json"
TAMANHO_LOTE = 10
_TIPO_DO_SINAL = {Sinal.DEBITO: TipoCategoria.SAIDA, Sinal.CREDITO: TipoCategoria.ENTRADA}


def _categorias_por_sinal() -> dict[Sinal, list[str]]:
    return {
        sinal: [s.nome for s in CATEGORIAS_PADRAO if s.tipo in (tipo, TipoCategoria.NEUTRA)]
        for sinal, tipo in _TIPO_DO_SINAL.items()
    }


def test_classifica_exemplos_com_ia_real():
    config = carregar_config()
    with ClassificadorLMStudio(config.ia_url, config.ia_modelo) as ia:
        if not ia.esta_online():
            pytest.skip(f"LM Studio offline em {config.ia_url}")

        dados = json.loads(ESPERADO.read_text(encoding="utf-8"))
        transacoes = dados["arquivos"]["extrato_exemplo.ofx"]["transacoes"]
        itens = [
            ItemClassificacao(
                id=i,
                descricao=t["descricao"],
                sinal=Sinal.DEBITO if t["valor_centavos"] < 0 else Sinal.CREDITO,
            )
            for i, t in enumerate(transacoes, start=1)
        ]
        esperado = {i: t["categoria_esperada"] for i, t in enumerate(transacoes, start=1)}
        categorias = _categorias_por_sinal()

        respostas = {}
        erros: Counter[str] = Counter()
        inicio = time.perf_counter()
        for k in range(0, len(itens), TAMANHO_LOTE):
            lote = itens[k : k + TAMANHO_LOTE]
            try:
                for r in ia.classificar(lote, categorias):
                    respostas[r.id] = r
            except ErroIA as erro:
                erros[erro.codigo] += 1
        duracao = time.perf_counter() - inicio

    total = len(itens)
    acertos_por_cat: Counter[str] = Counter()
    total_por_cat: Counter[str] = Counter(esperado.values())
    erradas = []
    for item in itens:
        r = respostas.get(item.id)
        if r is not None and r.categoria == esperado[item.id]:
            acertos_por_cat[esperado[item.id]] += 1
        else:
            erradas.append((item, r))
    acertos = sum(acertos_por_cat.values())

    print(
        f"\n[fumaca ia] itens={total} respondidos={len(respostas)} acertos={acertos} "
        f"acerto={100 * acertos / total:.1f}% tempo={duracao:.1f}s "
        f"lotes={-(-total // TAMANHO_LOTE)} erros={dict(erros)}"
    )
    for cat in sorted(total_por_cat):
        print(f"  {cat}: {acertos_por_cat[cat]}/{total_por_cat[cat]}")
    for item, r in erradas:  # descricoes FALSAS (exemplos/)
        obtida = f"{r.categoria} ({r.confianca:.2f})" if r else "-"
        print(f"  x {item.descricao!r}: esperado={esperado[item.id]} obtido={obtida}")

    assert len(respostas) >= 0.9 * total
