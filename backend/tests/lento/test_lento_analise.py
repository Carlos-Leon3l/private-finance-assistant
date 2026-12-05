"""`GET /analise` com 24 meses x 10 mil lancamentos/mes: p95 < 150 ms (`-m lento`, falsos).

Fase 3a (RNF-02): o banco tem 2 usuarios com o mesmo volume; a API (usuario 1) so soma o dele.
"""

import hashlib
import sqlite3
import statistics
import time
from datetime import date
from pathlib import Path

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import AcessoSqlite, abrir_banco
from assistente.config import carregar_config
from assistente.dominio.normalizacao import normalizar_para_hash_v1, normalizar_para_regra

pytestmark = pytest.mark.lento

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
V1 = "/api/v1"
MESES = 24
POR_MES = 10_000
LIMITE_P95_S = 0.150
USUARIOS = 2


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "lento_analise.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


def _popular(config) -> None:
    """Para cada um dos 2 usuarios: 24 meses x 10 mil lancamentos falsos; ~3/4 classificados;
    algumas assinaturas fixas."""
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        with banco.transacao():
            AcessoSqlite(sessao=banco.sessao).usuarios.criar("segundo", None, "membro", "$h$")
            banco.com_usuario(2).categorias.semear_padrao()
        for usuario in range(1, USUARIOS + 1):
            _popular_usuario(config, banco.com_usuario(usuario))
    finally:
        banco.fechar()


def _popular_usuario(config, banco) -> None:
    with banco.transacao():
        ids = {c.nome: c.id for c in banco.categorias.listar()}
        conta = banco.contas.obter_ou_criar_conta("", None, "Gerada")
        imp = banco.importacoes.criar_importacao(conta.id, "csv", "f" * 64)
    saidas = [i for n, i in ids.items() if n in ("Mercado", "Transporte", "Lazer", "Moradia")]
    invest = ids["Investimentos"]
    entrada = ids["Salário e Renda"]
    usuario = banco.usuario_id

    linhas = []
    for m in range(MESES):
        ano, mes = 2025 + (m + 5) // 12, (m + 5) % 12 + 1
        for i in range(POR_MES):
            n = m * POR_MES + i
            if i < 3:  # assinaturas: mesma descricao todo mes
                descricao, valor, cat = f"ASSINATURA FALSA {i}", -(2990 + 1000 * i), saidas[0]
            else:
                descricao = f"COMPRA GERADA {n:06d}"
                valor = -(100 + (n * 53) % 50000) if n % 5 else 100 + n % 90000
                cat = None if n % 4 == 0 else (saidas[n % len(saidas)] if valor < 0 else entrada)
                if n % 97 == 0:
                    cat = invest
            hash_desc = normalizar_para_hash_v1(descricao)
            linhas.append(
                (
                    usuario, conta.id, imp.id, "csv", date(ano, mes, 1 + i % 28).isoformat(),
                    descricao, hash_desc, normalizar_para_regra(descricao), valor,
                    hashlib.sha256(f"lento-analise|{usuario}|{n}".encode()).hexdigest(), cat,
                    None if cat is None else "usuario",
                    "sem_categoria" if cat is None else "classificada",
                    "2026-01-01T00:00:00+00:00",
                )
            )  # fmt: skip
    conn = sqlite3.connect(config.db_path)
    with conn:
        conn.executemany(
            "INSERT INTO transacoes (usuario_id, conta_id, importacao_id, formato, data,"
            " descricao, descricao_hash, descricao_regra, valor_centavos, hash_unico,"
            " categoria_id, origem_categoria, estado, criada_em)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            linhas,
        )
    conn.close()


def test_analise_p95_abaixo_de_150ms_com_2_usuarios_de_24_meses_de_10_mil(config):
    app = criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        _popular(config)
        params = {"de": "2025-06-01", "ate": "2027-05-31"}
        r = c.get(f"{V1}/analise", params=params)  # aquecimento
        assert r.status_code == 200, r.text
        tempos = []
        for _ in range(30):
            inicio = time.perf_counter()
            r = c.get(f"{V1}/analise", params=params)
            tempos.append(time.perf_counter() - inicio)
            assert r.status_code == 200
        corpo = r.json()
        assert len(corpo["meses"]) == MESES
        assert sum(m["quantidade"] for m in corpo["meses"]) == MESES * POR_MES
        assert any(i["tipo"] == "recorrente" for i in corpo["insights"])
        for mes in (corpo["meses"][0], corpo["meses"][11], corpo["meses"][-1]):
            resumo = c.get(f"{V1}/resumo", params={"mes": mes["mes"]}).json()
            assert (mes["entradas"], mes["saidas"], mes["saldo"]) == (
                resumo["entradas"],
                resumo["saidas"],
                resumo["saldo_mes"],
            )
    p95 = statistics.quantiles(tempos, n=20)[-1]
    print(f"\nRF-02 analise p95 (2 usuarios x 24 meses x 10k): {p95 * 1000:.1f} ms")
    assert p95 < LIMITE_P95_S
