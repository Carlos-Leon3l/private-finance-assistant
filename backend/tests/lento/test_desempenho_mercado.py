"""RNF-03 (Fase 2), `-m lento`: `GET /mercado` com p95 < 50 ms com 30 ativos x 5 anos.

Cotacoes 100% ficticias geradas aqui, banco temporario, sem rede.
"""

import statistics
import time
from datetime import date, timedelta
from pathlib import Path

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.api.rotas.mercado import obter_hoje
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.config import carregar_config
from assistente.dominio.mercado import INDICADORES_BCB, LIMITE_ATIVOS, Ponto, serie_yahoo

pytestmark = pytest.mark.lento

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
V1 = "/api/v1"
HOJE = date(2026, 12, 4)


def _uteis(anos: int) -> list[date]:
    d, datas = HOJE - timedelta(days=365 * anos), []
    while d <= HOJE:
        if d.weekday() < 5:
            datas.append(d)
        d += timedelta(days=1)
    return datas


def test_get_mercado_p95_abaixo_de_50ms(tmp_path):
    config = carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "lento.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    app.dependency_overrides[obter_hoje] = lambda: HOJE
    datas = _uteis(5)
    with cliente_autenticado(app) as c:
        banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
        try:
            existentes = len(banco.mercado.listar_ativos())
            for i in range(LIMITE_ATIVOS - existentes):
                banco.mercado.adicionar_ativo(f"GER{i}", f"Gerado {i}", "acao")
            for ativo in banco.mercado.listar_ativos():
                pontos = [Ponto(d, 100_0000 + (j * 37) % 5_000) for j, d in enumerate(datas)]
                banco.mercado.gravar_cotacoes(serie_yahoo(ativo.codigo), pontos)
            for ind in INDICADORES_BCB:
                banco.mercado.gravar_cotacoes(ind.serie, [Ponto(d, 149_000) for d in datas])
            assert len(banco.mercado.listar_ativos()) == LIMITE_ATIVOS
        finally:
            banco.fechar()

        assert len(c.get(f"{V1}/mercado").json()["ativos"]) == LIMITE_ATIVOS  # aquece
        tempos = []
        for _ in range(40):
            inicio = time.perf_counter()
            r = c.get(f"{V1}/mercado")
            tempos.append(time.perf_counter() - inicio)
            assert r.status_code == 200
    p95 = statistics.quantiles(tempos, n=20)[-1]
    print(f"\nRNF-03 GET /mercado p95: {p95 * 1000:.1f} ms")
    assert p95 < 0.050
