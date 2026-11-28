"""Constantes e utilitarios dos testes da API (somente dados falsos de `exemplos/`)."""

import json
from pathlib import Path

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))
OFX = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()
CSV = (EXEMPLOS / "extrato_exemplo.csv").read_bytes()
BASE = "http://127.0.0.1"
V1 = "/api/v1"


def enviar(cliente, conteudo: bytes, nome: str, **campos):
    return cliente.post(f"{V1}/importacoes", files={"arquivo": (nome, conteudo)}, data=campos)


def enviar_ofx(cliente, conteudo: bytes = OFX, nome: str = "extrato.ofx", **campos):
    return enviar(cliente, conteudo, nome, **campos)


def enviar_csv(cliente, conteudo: bytes = CSV, nome: str = "extrato.csv", **campos):
    return enviar(cliente, conteudo, nome, **campos)


def id_categoria(cliente, nome: str) -> int:
    for c in cliente.get(f"{V1}/categorias", params={"incluir_inativas": True}).json():
        if c["nome"] == nome:
            return c["id"]
    raise AssertionError(f"categoria ausente: {nome}")


def todas_transacoes(cliente, **filtros) -> list[dict]:
    r = cliente.get(f"{V1}/transacoes", params={"por_pagina": 200, **filtros})
    assert r.status_code == 200, r.text
    return r.json()["itens"]


def assert_problema(resposta, status: int) -> dict:
    assert resposta.status_code == status, resposta.text
    assert resposta.headers["content-type"].startswith("application/problem+json")
    corpo = resposta.json()
    assert {"type", "title", "status", "detail"} <= set(corpo)
    assert corpo["status"] == status
    assert "input" not in corpo
    for item in corpo.get("erros") or []:
        assert set(item) == {"loc", "type"}
    return corpo
