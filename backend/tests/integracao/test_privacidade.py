"""RNF-01: nenhuma descricao, valor ou numero de conta de `exemplos/` em logs nem em erros HTTP.

Exercita importacao (OFX e CSV), busca, CSV invalido, OFX corrompido, validacao com
valores reais no corpo, falhas da IA (rede, JSON invalido e excecao com texto financeiro)
e `/tarefas` + `/saude`. Captura TODOS os logs do servidor (raiz em DEBUG + uvicorn,
fastapi, starlette) e todas as respostas de erro.
"""

import json
import logging
import re
from pathlib import Path

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.classificar import processar_proxima_tarefa
from assistente.config import carregar_config

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()
CSV = (EXEMPLOS / "extrato_exemplo.csv").read_bytes()
V1 = "/api/v1"
LOGGERS = ("", "uvicorn", "uvicorn.error", "uvicorn.access", "fastapi", "starlette", "assistente")


def _brl(centavos: int) -> list[str]:
    reais, cent = divmod(abs(centavos), 100)
    milhar = f"{reais:,}".replace(",", ".")
    return [f"{milhar},{cent:02d}", f"{reais},{cent:02d}", f"{reais}.{cent:02d}"]


def _proibidos() -> tuple[set[str], list[re.Pattern[str]]]:
    textos: set[str] = set()
    valores: set[int] = set()
    for arquivo in ESPERADO["arquivos"].values():
        for t in arquivo["transacoes"]:
            textos.add(t["descricao"])
            valores.add(t["valor_centavos"])
        valores.add(arquivo["saldo_ledger"]["valor_centavos"])
    conta = ESPERADO["conta"]["acctid"]
    textos |= {conta, re.sub(r"\D", "", conta)}
    padroes = []
    for v in valores:
        candidatos = [str(abs(v))] + _brl(v) if abs(v) >= 1000 else _brl(v)
        for c in candidatos:
            padroes.append(re.compile(rf"(?<![\d.,]){re.escape(c)}(?![\d])"))
    return textos, padroes


class IaQueVaza:
    """IA que falha com o texto da transacao na mensagem (o sistema nao pode repassa-lo)."""

    def esta_online(self) -> bool:
        return True

    def classificar(self, itens, categorias_por_sinal):
        raise ValueError("falhou em " + "; ".join(f"{i.descricao} {i.id}" for i in itens))


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "priv.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


def _processar(config, ia, vezes: int) -> None:
    banco = abrir_banco(config.db_path, segredo=config.segredo, usuario_id=1)
    try:
        for _ in range(vezes):
            processar_proxima_tarefa(banco, banco.fila, ia)
    finally:
        banco.fechar()


def test_nada_financeiro_em_logs_e_erros(config, caplog):
    for nome in LOGGERS:
        caplog.set_level(logging.DEBUG, logger=nome)
    respostas_erro = []

    def guardar(r):
        if r.status_code >= 400:
            respostas_erro.append(r)
        return r

    app = criar_app(config, ia=ClassificadorFalso("offline"), senhas=senhas_rapidas())
    with cliente_autenticado(app) as c:
        up = f"{V1}/importacoes"
        assert c.post(up, files={"arquivo": ("e.ofx", OFX)}).status_code == 201
        csv = {"perfil": "exemplo", "conta_apelido": "Conta CSV"}
        assert c.post(up, files={"arquivo": ("e.csv", CSV)}, data=csv).status_code == 201

        # busca e filtros com descricao real
        for t in ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"][:5]:
            assert c.get(f"{V1}/transacoes", params={"busca": t["descricao"]}).status_code == 200

        # CSV invalido (valor com 3 casas, data impossivel), sem perfil, OFX corrompido
        linhas = CSV.decode("utf-8-sig").splitlines()
        com_valor_ruim = linhas[:2] + [linhas[2].replace(",00;", ",005;", 1)] + linhas[3:]
        com_data_ruim = linhas[:3] + [linhas[3].replace("/11/", "/13/", 1)] + linhas[4:]
        for conteudo in (com_valor_ruim, com_data_ruim):
            arquivo = ("e.csv", "\n".join(conteudo).encode("utf-8"))
            guardar(c.post(up, files={"arquivo": arquivo}, data=csv))
        guardar(c.post(up, files={"arquivo": ("e.csv", CSV[:-7] + b"\n;;x")}, data=csv))
        guardar(c.post(up, files={"arquivo": ("e.csv", CSV)}, data={"conta_apelido": "X"}))
        guardar(c.post(up, files={"arquivo": ("e.ofx", OFX[:3000])}))
        guardar(c.post(up, files={"arquivo": ("e.exe", OFX)}))

        # validacao com valores reais no corpo / query
        descricao = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["transacoes"][0]["descricao"]
        guardar(c.post(f"{V1}/categorias", json={"nome": descricao * 3, "tipo": "saida"}))
        guardar(c.post(f"{V1}/categorias", json={"nome": descricao, "tipo": "-1.400,00"}))
        guardar(c.get(f"{V1}/transacoes", params={"busca": descricao * 10}))
        guardar(c.get(f"{V1}/transacoes", params={"mes": "-R$ 1.400,00"}))
        guardar(c.patch(f"{V1}/transacoes/1", json={"categoria_id": "-3.800,00"}))
        guardar(c.patch(f"{V1}/transacoes/999999", json={"categoria_id": 1}))

        # falhas da IA: rede, JSON invalido e excecao com texto financeiro
        _processar(config, ClassificadorFalso("offline"), 2)
        _processar(config, ClassificadorFalso("json_invalido"), 2)
        _processar(config, IaQueVaza(), 3)
        tarefas = c.get(f"{V1}/tarefas")
        assert tarefas.status_code == 200
        assert any(t["erro"] for t in tarefas.json())
        assert c.get(f"{V1}/saude").json()["ia"] == "offline"

    assert len(respostas_erro) >= 10
    assert all(r.status_code in (404, 413, 415, 422) for r in respostas_erro)

    # logger `httpx` e do CLIENTE de teste (registra a URL que o proprio teste montou)
    registros = [r for r in caplog.records if r.name != "httpx"]
    assert any(r.name == "assistente.api" for r in registros)
    textos_log = [r.getMessage() for r in registros] + [r.exc_text or "" for r in registros]
    corpo = "\n".join(textos_log + [r.text for r in respostas_erro] + [tarefas.text])

    textos, padroes = _proibidos()
    vazados = [t for t in textos if t in corpo]
    vazados += [p.pattern for p in padroes if p.search(corpo)]
    assert vazados == []
