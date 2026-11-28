"""Fixtures da API: banco SQLite temporario + IA falsa. Somente dados falsos de `exemplos/`."""

import pytest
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
    return criar_app(config, ia=ia)


@pytest.fixture
def cliente(app):
    with TestClient(app, base_url=BASE) as c:
        yield c
