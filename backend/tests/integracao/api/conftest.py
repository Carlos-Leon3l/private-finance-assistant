"""Fixtures da API: banco SQLite temporario + IA falsa. Somente dados falsos de `exemplos/`.

`cliente` ja vem autenticado como o primeiro admin (dono inicial, usuario 1): as suites
existentes continuam valendo sob "negar por padrao". `cliente_anonimo` nao tem sessao.
"""

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas
from apoio_api import BASE, EXEMPLOS
from fastapi.testclient import TestClient

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.config import carregar_config


@pytest.fixture
def config(tmp_path):
    return carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "api.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(EXEMPLOS / "perfis_csv"),
        }
    )


@pytest.fixture
def ia():
    return ClassificadorFalso()


@pytest.fixture
def app(config, ia):
    return criar_app(config, ia=ia, senhas=senhas_rapidas())


@pytest.fixture
def cliente(app):
    with cliente_autenticado(app) as c:
        yield c


@pytest.fixture
def cliente_anonimo(app):
    with TestClient(app, base_url=BASE) as c:
        yield c
