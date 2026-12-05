"""Privacidade do acesso (RNF-01, RF-04, RF-05): login, senha, token e hash marcadores nunca
aparecem em logs (caplog, todos os loggers), em respostas de erro nem no banco (exceto o
`login` na tabela `usuarios` e o hash Argon2 em `usuarios.senha_hash`).

Somente credenciais ficticias, em um banco temporario.
"""

import hashlib
import logging
import sqlite3

from apoio_acesso import CLIENTE_LOCAL, senhas_rapidas
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config

BASE = "http://127.0.0.1"
V1 = "/api/v1"
LOGIN = "loginmarcador"
SENHA = "SenhaMarcadora-7Q2"
SENHA_NOVA = "OutraSenhaMarcadora-9Z"
SENHA_ERRADA = "SenhaErradaMarcadora-3K"


def _bytes_do_banco(caminho) -> bytes:
    conteudo = b""
    for sufixo in ("", "-wal"):
        arquivo = caminho.with_name(caminho.name + sufixo)
        if arquivo.exists():
            conteudo += arquivo.read_bytes()
    return conteudo


def test_credenciais_nao_vazam(tmp_path, caplog):
    caplog.set_level(logging.DEBUG)
    caminho = tmp_path / "privacidade.db"
    config = carregar_config(
        {"ASSISTENTE_DB_PATH": str(caminho), "ASSISTENTE_SEGREDO": "segredo-de-teste"}
    )
    app = criar_app(config, ia=ClassificadorFalso("offline"), senhas=senhas_rapidas())
    respostas = []

    with TestClient(app, base_url=BASE, headers={"origin": BASE}, client=CLIENTE_LOCAL) as c:

        def chamar(metodo, caminho_rota, **kwargs):
            r = c.request(metodo, f"{V1}{caminho_rota}", **kwargs)
            respostas.append(r)
            return r

        # validacoes que poderiam ecoar a entrada
        chamar("POST", "/acesso/primeiro-admin", json={"login": LOGIN, "nome": "N", "senha": LOGIN})
        chamar(
            "POST", "/acesso/primeiro-admin", json={"login": LOGIN, "nome": "N", "senha": "curta"}
        )
        chamar("POST", "/acesso/primeiro-admin", json={"login": LOGIN, "senha": SENHA})
        r = chamar(
            "POST", "/acesso/primeiro-admin", json={"login": LOGIN, "nome": "N", "senha": SENHA}
        )
        assert r.status_code == 204
        token = c.cookies.get("assistente_sessao")
        assert token
        chamar("GET", "/eu")
        chamar("POST", "/eu/senha", json={"senha_atual": SENHA_ERRADA, "nova_senha": SENHA_NOVA})
        chamar("POST", "/eu/senha", json={"senha_atual": SENHA, "nova_senha": LOGIN.upper()})
        assert (
            chamar(
                "POST", "/eu/senha", json={"senha_atual": SENHA, "nova_senha": SENHA_NOVA}
            ).status_code
            == 204
        )
        assert chamar("DELETE", "/sessao").status_code == 204

    with TestClient(app, base_url=BASE) as c:
        for senha in (SENHA_ERRADA, SENHA):  # senha antiga agora e errada
            r = c.post(f"{V1}/sessao", json={"login": LOGIN, "senha": senha})
            respostas.append(r)
            assert r.status_code == 401
        for _ in range(5):  # ate o bloqueio (429)
            respostas.append(c.post(f"{V1}/sessao", json={"login": LOGIN, "senha": SENHA_ERRADA}))
        assert respostas[-1].status_code == 429
        r = c.post(f"{V1}/sessao", json={"login": "ninguem", "senha": SENHA_ERRADA})
        respostas.append(r)

    conn = sqlite3.connect(caminho)
    try:
        ((hash_senha,),) = conn.execute("SELECT senha_hash FROM usuarios WHERE login = ?", (LOGIN,))
        tokens = [h for (h,) in conn.execute("SELECT token_hash FROM sessoes")]
        tabelas_sem_login = ["sessoes", "codigos_acesso", "tarefas"]
        for tabela in tabelas_sem_login:
            for linha in conn.execute(f"SELECT * FROM {tabela}"):  # noqa: S608 - nomes fixos
                assert LOGIN not in repr(tuple(linha)), tabela
    finally:
        conn.close()
    assert hash_senha.startswith("$argon2id$")
    assert hashlib.sha256(token.encode()).hexdigest() not in tokens  # sessao encerrada

    proibidos = [LOGIN, SENHA, SENHA_NOVA, SENHA_ERRADA, token, hash_senha]
    logs = caplog.text
    for marcador in proibidos:
        assert marcador not in logs
    for r in respostas:
        texto = r.text + " ".join(f"{k}:{v}" for k, v in r.headers.items() if k != "set-cookie")
        # `GET /eu` devolve o proprio login; erros nunca o repetem
        marcadores = proibidos if r.status_code >= 400 else proibidos[1:]
        for marcador in marcadores:
            assert marcador not in texto, (r.status_code, r.request.url.path)
    assert sum(r.status_code >= 400 for r in respostas) >= 10
    banco = _bytes_do_banco(caminho)
    for marcador in (SENHA, SENHA_NOVA, SENHA_ERRADA, token):
        assert marcador.encode() not in banco


LOGIN_CONVIDADO = "convidadomarcador"
SENHA_CONVIDADO = "SenhaConvidadoMarcadora-5T"
SENHA_REDEFINIDA = "SenhaRedefinidaMarcadora-8W"


def test_codigos_de_convite_e_redefinicao_nao_vazam(tmp_path, caplog):
    """Codigos de uso unico (RF-07/RF-08): so na resposta que os gera. Nunca em log, em
    erro nem no banco (so o sha256 do codigo normalizado)."""
    caplog.set_level(logging.DEBUG)
    caminho = tmp_path / "privacidade-codigos.db"
    config = carregar_config(
        {"ASSISTENTE_DB_PATH": str(caminho), "ASSISTENTE_SEGREDO": "segredo-de-teste"}
    )
    app = criar_app(config, ia=ClassificadorFalso("offline"), senhas=senhas_rapidas())
    erros = []

    with TestClient(app, base_url=BASE, headers={"origin": BASE}, client=CLIENTE_LOCAL) as admin:
        r = admin.post(
            f"{V1}/acesso/primeiro-admin", json={"login": LOGIN, "nome": "N", "senha": SENHA}
        )
        assert r.status_code == 204
        convite = admin.post(f"{V1}/convites").json()["codigo"]
        with TestClient(app, base_url=BASE, headers={"origin": BASE}) as c:
            corpo = {"codigo": convite, "login": LOGIN_CONVIDADO, "nome": "C"}
            aceitar = f"{V1}/convites/aceitar"
            erros.append(c.post(aceitar, json={**corpo, "senha": "curta"}))
            erros.append(c.post(aceitar, json={**corpo, "login": LOGIN, "senha": SENHA_CONVIDADO}))
            r = c.post(aceitar, json={**corpo, "senha": SENHA_CONVIDADO})
            assert r.status_code == 204
            erros.append(c.post(aceitar, json={**corpo, "senha": SENHA_CONVIDADO}))
            id_convidado = c.get(f"{V1}/eu").json()["id"]
        redefinicao = admin.post(f"{V1}/usuarios/{id_convidado}/redefinicao").json()["codigo"]
        with TestClient(app, base_url=BASE) as c:
            usar = f"{V1}/redefinicoes/usar"
            erros.append(c.post(usar, json={"codigo": redefinicao, "nova_senha": "curta"}))
            certo = {"codigo": redefinicao, "nova_senha": SENHA_REDEFINIDA}
            assert c.post(usar, json=certo).status_code == 204
            erros.append(c.post(usar, json=certo))

    assert all(r.status_code >= 400 for r in erros)
    codigos = [convite, convite.replace("-", ""), redefinicao, redefinicao.replace("-", "")]
    proibidos = [*codigos, SENHA_CONVIDADO, SENHA_REDEFINIDA]
    for marcador in proibidos:
        assert marcador not in caplog.text
    for r in erros:
        for marcador in [*proibidos, LOGIN_CONVIDADO, LOGIN]:
            assert marcador not in r.text, (r.status_code, r.request.url.path)
    banco = _bytes_do_banco(caminho)
    for marcador in proibidos:
        assert marcador.encode() not in banco
