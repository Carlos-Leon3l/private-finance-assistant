"""Apoio dos testes de coletores: MockTransport com registro e fixtures ficticias."""

from collections.abc import Callable
from pathlib import Path

import httpx

from assistente.adaptadores.mercado.rede_segura import ClienteSeguro

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "mercado"


class RedeReal(AssertionError):
    """Um teste tentou abrir socket ou resolver DNS de verdade."""


def ler_fixture(nome: str) -> bytes:
    return (FIXTURES / nome).read_bytes()


Manipulador = Callable[[httpx.Request], httpx.Response]


class Rede:
    """MockTransport + registro das requisicoes feitas."""

    def __init__(self, manipulador: Manipulador) -> None:
        self.requisicoes: list[httpx.Request] = []

        def registrar(requisicao: httpx.Request) -> httpx.Response:
            self.requisicoes.append(requisicao)
            return manipulador(requisicao)

        self.cliente = httpx.Client(transport=httpx.MockTransport(registrar))


def resolvedor_publico(_host: str, _porta: int) -> list[str]:
    return ["8.8.8.8"]


def montar_cliente(
    manipulador: Manipulador, resolvedor: Callable[[str, int], list[str]] | None = None
) -> tuple[ClienteSeguro, Rede]:
    rede = Rede(manipulador)
    cliente = ClienteSeguro(rede.cliente, resolvedor=resolvedor or resolvedor_publico)
    return cliente, rede
