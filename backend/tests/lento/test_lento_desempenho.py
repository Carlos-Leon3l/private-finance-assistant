"""RNF-03 (desempenho), `-m lento`. Dados gerados (100% falsos), banco temporario, sem IA real.

- importar 1.000 transacoes pela API (sem IA) em menos de 2 s;
- `GET /resumo` com p95 < 100 ms com 10.000 transacoes no banco, distribuidas em 24 meses
  (~420 por mes, uso realista). Com as 10.000 no MESMO mes o custo e dominado pela leitura
  do mes no adaptador SQLite (`transacoes_do_mes`, ~170 ms) - fora do escopo da API.
"""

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
from assistente.portas.repositorio import NovaTransacao

pytestmark = pytest.mark.lento

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
V1 = "/api/v1"


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "lento.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


def _csv_gerado(n: int) -> bytes:
    linhas = ["Data;Descrição;Valor;Saldo"]
    for i in range(n):
        dia = 1 + i % 28
        centavos = 100 + (i * 37) % 90000
        sinal = "-" if i % 5 else ""
        valor = f"{sinal}R$ {centavos // 100},{centavos % 100:02d}"
        linhas.append(f"{dia:02d}/03/2026;LOJA GERADA {i:05d};{valor};R$ 0,00")
    return ("﻿" + "\n".join(linhas)).encode("utf-8")


def test_importar_1000_transacoes_em_menos_de_2s(config):
    conteudo = _csv_gerado(1000)
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        inicio = time.perf_counter()
        r = c.post(
            f"{V1}/importacoes",
            files={"arquivo": ("gerado.csv", conteudo)},
            data={"perfil": "exemplo", "conta_apelido": "Gerada"},
        )
        duracao = time.perf_counter() - inicio
    assert r.status_code == 201, r.text
    assert r.json()["novas"] == 1000
    print(f"\nRNF-03 importar 1000: {duracao * 1000:.0f} ms")
    assert duracao < 2.0


def _popular(config, n: int) -> None:
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        with banco.transacao():
            conta = banco.contas.obter_ou_criar_conta("", None, "Gerada")
            imp = banco.importacoes.criar_importacao(conta.id, "csv", "f" * 64)
            for i in range(n):
                descricao = f"COMPRA GERADA {i:05d}"
                valor = -(100 + (i * 53) % 50000) if i % 4 else 100 + i
                banco.transacoes.inserir_se_nova(
                    NovaTransacao(
                        conta_id=conta.id,
                        importacao_id=imp.id,
                        formato="csv",
                        data=date(2025 + (i % 24 + 5) // 12, (i % 24 + 5) % 12 + 1, 1 + i % 28),
                        descricao=descricao,
                        descricao_hash=normalizar_para_hash_v1(descricao),
                        descricao_regra=normalizar_para_regra(descricao),
                        valor_centavos=valor,
                        hash_unico=hashlib.sha256(f"lento|{i}".encode()).hexdigest(),
                    )
                )
    finally:
        banco.fechar()


def test_resumo_p95_abaixo_de_100ms_com_10000_transacoes(config):
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        _popular(config, 10_000)
        assert c.get(f"{V1}/transacoes").json()["total"] == 10_000
        c.get(f"{V1}/resumo", params={"mes": "2026-05"})  # aquecimento
        tempos = []
        for _ in range(40):
            inicio = time.perf_counter()
            r = c.get(f"{V1}/resumo", params={"mes": "2026-05"})
            tempos.append(time.perf_counter() - inicio)
            assert r.status_code == 200
    p95 = statistics.quantiles(tempos, n=20)[-1]
    print(f"\nRNF-03 resumo p95 (10k): {p95 * 1000:.1f} ms")
    assert r.json()["sem_categoria"]["quantidade"] == pytest.approx(10_000 / 24, abs=1)
    assert p95 < 0.100
