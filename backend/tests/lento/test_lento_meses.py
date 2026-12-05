"""`GET /meses` com 10.000 transacoes em 24 meses: p95 < 100 ms (`-m lento`, dados falsos)."""

import hashlib
import statistics
import time
from datetime import date
from pathlib import Path

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.config import carregar_config
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.repositorio import NovaTransacao

pytestmark = pytest.mark.lento

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
V1 = "/api/v1"
TOTAIS = ("entradas", "saidas", "saldo_mes", "no_vermelho")


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "lento_meses.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


def _popular(config, n: int) -> None:
    """n transacoes falsas em 24 meses; ~2/3 classificadas (saida, entrada e neutra)."""
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        with banco.transacao():
            categorias = banco.categorias.listar()
            por_tipo = {c.tipo.value: c.id for c in categorias}
            conta = banco.contas.obter_ou_criar_conta("", None, "Gerada")
            imp = banco.importacoes.criar_importacao(conta.id, "csv", "e" * 64)
            for i in range(n):
                descricao = f"COMPRA GERADA {i:05d}"
                valor = -(100 + (i * 53) % 50000) if i % 4 else 100 + i
                tid, _ = banco.transacoes.inserir_se_nova(
                    NovaTransacao(
                        conta_id=conta.id,
                        importacao_id=imp.id,
                        formato="csv",
                        data=date(2025 + (i % 24 + 5) // 12, (i % 24 + 5) % 12 + 1, 1 + i % 28),
                        descricao=descricao,
                        descricao_hash=normalizar_para_hash_v1(descricao),
                        descricao_regra=normalizar_para_regra(descricao),
                        valor_centavos=valor,
                        hash_unico=hashlib.sha256(f"lento-meses|{i}".encode()).hexdigest(),
                    )
                )
                tipo = ("saida", "entrada", "neutra", None)[i % 4 if i % 3 else 3]
                if tipo is not None:
                    banco.transacoes.atualizar_categoria(
                        tid, por_tipo[tipo], Origem.USUARIO, Estado.CLASSIFICADA
                    )
    finally:
        banco.fechar()


def test_meses_p95_abaixo_de_100ms_com_10000_transacoes(config):
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        _popular(config, 10_000)
        c.get(f"{V1}/meses")  # aquecimento
        tempos = []
        for _ in range(40):
            inicio = time.perf_counter()
            r = c.get(f"{V1}/meses")
            tempos.append(time.perf_counter() - inicio)
            assert r.status_code == 200
        meses = r.json()
        assert len(meses) == 24
        assert sum(m["quantidade"] for m in meses) == 10_000
        for m in (meses[0], meses[11], meses[-1]):
            resumo = c.get(f"{V1}/resumo", params={"mes": m["mes"]}).json()
            assert {k: m[k] for k in TOTAIS} == {k: resumo[k] for k in TOTAIS}
    p95 = statistics.quantiles(tempos, n=20)[-1]
    print(f"\nRF-07 meses p95 (10k/24 meses): {p95 * 1000:.1f} ms")
    assert p95 < 0.100
