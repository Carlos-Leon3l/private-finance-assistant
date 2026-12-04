"""Fixtures dos coletores de mercado. Nenhum teste aqui acessa a rede.

`bloquear_rede` (autouse) faz qualquer socket real ou resolucao DNS falhar; as
respostas vem de `httpx.MockTransport` e de fixtures ficticias.
"""

import socket
from collections.abc import Callable, Iterator

import pytest
from apoio_mercado import RedeReal, montar_cliente


@pytest.fixture(autouse=True)
def bloquear_rede(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    def proibido(*_: object, **__: object) -> None:
        raise RedeReal("acesso real a rede em teste")

    monkeypatch.setattr(socket.socket, "connect", proibido)
    monkeypatch.setattr(socket.socket, "connect_ex", proibido)
    monkeypatch.setattr(socket, "getaddrinfo", proibido)
    monkeypatch.setattr(socket, "create_connection", proibido)
    yield


@pytest.fixture
def montar() -> Callable:
    return montar_cliente
