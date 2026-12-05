"""/saude, /tarefas, /classificacao/reprocessar, OpenAPI e protecoes de borda (RF-09)."""

import logging
import sqlite3

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas
from apoio_api import V1, assert_problema, enviar_ofx
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.api.app import hosts_permitidos
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.config import carregar_config

ROTAS = {
    ("post", "/api/v1/importacoes"),
    ("get", "/api/v1/importacoes"),
    ("delete", "/api/v1/importacoes/{importacao_id}"),
    ("get", "/api/v1/contas"),
    ("get", "/api/v1/transacoes"),
    ("patch", "/api/v1/transacoes/{transacao_id}"),
    ("get", "/api/v1/categorias"),
    ("post", "/api/v1/categorias"),
    ("patch", "/api/v1/categorias/{categoria_id}"),
    ("delete", "/api/v1/categorias/{categoria_id}"),
    ("get", "/api/v1/regras"),
    ("patch", "/api/v1/regras/{regra_id}"),
    ("delete", "/api/v1/regras/{regra_id}"),
    ("get", "/api/v1/resumo"),
    ("post", "/api/v1/classificacao/reprocessar"),
    ("get", "/api/v1/tarefas"),
    ("get", "/api/v1/saude"),
}


def test_openapi_lista_todas_as_rotas(cliente):
    esquema = cliente.get("/openapi.json").json()
    encontradas = {(m, p) for p, ops in esquema["paths"].items() for m in ops}
    assert ROTAS <= encontradas
    schemas = esquema["components"]["schemas"]
    for dto in ("ResumoImportacaoDto", "TransacaoDto", "ResumoDto", "SaudeDto", "Problema"):
        assert dto in schemas
    assert cliente.get("/docs").status_code == 200


def test_saude_online(cliente):
    assert cliente.get(f"{V1}/saude").json() == {
        "banco": "ok",
        "ia": "online",
        "tarefas_pendentes": 0,
    }
    enviar_ofx(cliente)
    assert cliente.get(f"{V1}/saude").json()["tarefas_pendentes"] > 0


def test_saude_ia_offline(config):
    app = criar_app(config, ia=ClassificadorFalso("offline"), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        assert c.get(f"{V1}/saude").json()["ia"] == "offline"


def test_saude_banco_com_erro(config):
    def quebrada(_usuario_id):
        raise RuntimeError("banco fora")

    app = criar_app(config, repo_factory=quebrada, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        r = c.get(f"{V1}/saude")
        assert r.status_code == 200
        assert r.json()["banco"] == "erro"


def test_repo_factory_injetada_e_fechada_por_requisicao(config):
    abertos = []

    def fabrica(usuario_id):
        banco = abrir_banco(config.db_path, segredo="s", usuario_id=usuario_id)
        abertos.append(banco)
        return banco

    app = criar_app(config, repo_factory=fabrica, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        assert c.get(f"{V1}/categorias").status_code == 200
        assert c.get(f"{V1}/contas").status_code == 200
    assert len(abertos) == 2
    for banco in abertos:
        with pytest.raises(sqlite3.ProgrammingError):  # conexao fechada
            banco.conexao.execute("SELECT 1")


def test_tarefas_e_reprocessar(cliente, config):
    enviar_ofx(cliente)
    tarefas = cliente.get(f"{V1}/tarefas").json()
    assert tarefas and set(tarefas[0]) == {
        "id",
        "tipo",
        "status",
        "tentativas",
        "erro",
        "itens",
        "criada_em",
    }
    assert all(isinstance(t["itens"], int) for t in tarefas)
    assert all(t["criada_em"].endswith(("Z", "+00:00")) for t in tarefas)
    # filtro opcional por tipo (a tela Mercado acompanha so a coleta)
    assert cliente.get(f"{V1}/tarefas?tipo=coletar_mercado").json() == []
    assert len(cliente.get(f"{V1}/tarefas?tipo=classificar").json()) == len(tarefas)
    assert cliente.get(f"{V1}/tarefas?tipo=Coletar-Mercado").status_code == 422
    # tudo ja esta na fila: nada a reprocessar
    r = cliente.post(f"{V1}/classificacao/reprocessar")
    assert r.status_code == 202 and r.json() == {"enfileiradas": 0}

    # tarefas que falham devolvem os itens a `sem_categoria`; reprocessar os enfileira de novo
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        ids = [t["id"] for t in tarefas]
        banco.conexao.execute(
            f"UPDATE tarefas SET status = 'falhou' WHERE id IN ({','.join('?' * len(ids))})", ids
        )
        banco.conexao.execute("UPDATE transacoes SET estado = 'sem_categoria'")
    finally:
        banco.fechar()
    r = cliente.post(f"{V1}/classificacao/reprocessar", params={"incluir_revisao": True})
    assert r.status_code == 202
    assert r.json()["enfileiradas"] == sum(t["itens"] for t in tarefas)
    assert cliente.get(f"{V1}/tarefas", params={"status": "falhou"}).json() == []
    assert all(
        t["itens"] <= config.ia_lote
        for t in cliente.get(f"{V1}/tarefas", params={"status": "pendente"}).json()
    )
    assert_problema(cliente.get(f"{V1}/tarefas", params={"status": "x"}), 422)


def test_bind_padrao_local_e_hosts():
    config = carregar_config({})
    assert config.host == "127.0.0.1"
    assert "127.0.0.1" in hosts_permitidos(config) and "*" not in hosts_permitidos(config)
    assert hosts_permitidos(carregar_config({"ASSISTENTE_HOST": "0.0.0.0"})) == ["*"]


def test_host_desconhecido_400(app):
    with TestClient(app, base_url="http://malicioso.example") as c:
        assert_problema(c.get(f"{V1}/saude"), 400)


def test_origem_externa_em_escrita_403(cliente):
    r = cliente.post(
        f"{V1}/categorias",
        json={"nome": "Pets", "tipo": "saida"},
        headers={"origin": "http://site.example"},
    )
    assert_problema(r, 403)
    r = cliente.post(
        f"{V1}/categorias",
        json={"nome": "Pets", "tipo": "saida"},
        headers={"origin": "http://127.0.0.1:8000"},
    )
    assert r.status_code == 201


def test_cabecalhos_de_seguranca(cliente):
    r = cliente.get(f"{V1}/categorias")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["cache-control"] == "no-store"
    assert "server" not in r.headers


def test_rota_inexistente_404_problem(cliente):
    assert_problema(cliente.get("/api/v1/nao-existe"), 404)
    assert_problema(cliente.put(f"{V1}/categorias"), 405)


def test_excecao_inesperada_500_generico(config, caplog):
    segredo = "TEXTO-DA-EXCECAO-SECRETO"

    class Quebrado:
        def __init__(self, _usuario_id):
            pass

        def __getattr__(self, nome):
            raise RuntimeError(segredo)

    app = criar_app(config, repo_factory=Quebrado, ia=ClassificadorFalso(), senhas=senhas_rapidas())
    caplog.set_level(logging.DEBUG)
    with cliente_autenticado(app) as c:
        r = c.get(f"{V1}/contas")
    corpo = assert_problema(r, 500)
    assert segredo not in r.text and corpo["detail"] == "erro interno"
    assert segredo not in caplog.text
    assert "RuntimeError" in caplog.text


def test_log_de_acesso_so_com_rota_template(cliente, caplog):
    enviar_ofx(cliente)
    caplog.set_level(logging.DEBUG)
    cliente.get(f"{V1}/transacoes", params={"busca": "termo-sigiloso", "mes": "2026-11"})
    cliente.patch(f"{V1}/transacoes/7", json={"categoria_id": 424242})
    mensagens = [r.getMessage() for r in caplog.records if r.name == "assistente.api"]
    assert "api: metodo=GET rota=/api/v1/transacoes status=200" in mensagens[0]
    assert "rota=/api/v1/transacoes/{transacao_id} status=404" in mensagens[1]
    # o logger `httpx` e o do CLIENTE de teste (fora do servidor)
    servidor = " | ".join(r.getMessage() for r in caplog.records if r.name != "httpx")
    assert "termo-sigiloso" not in servidor
    assert "424242" not in servidor
    assert "/7" not in servidor


def test_criar_app_repassa_ia_chave_e_ia_prefill_da_config(tmp_path):
    cfg = carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "t.db"),
            "ASSISTENTE_SEGREDO": "s",
            "ASSISTENTE_IA_CHAVE": "sk-teste-falsa",
            "ASSISTENTE_IA_PREFILL": "0",
        }
    )
    app = criar_app(cfg)
    ia = app.state.contexto.ia
    assert ia._cabecalhos == {"Authorization": "Bearer sk-teste-falsa"}
    assert ia._prefill is False
    ia.close()
