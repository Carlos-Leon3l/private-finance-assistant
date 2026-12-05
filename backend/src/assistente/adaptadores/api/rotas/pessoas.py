"""Pessoas, convites e redefinicao (RF-07, RF-08): rotas da #39.

Stub ja incluido em `app.py` com `EXIGE_SESSAO` (negar por padrao). As rotas publicas
desta area (`POST /convites/aceitar` e `POST /redefinicoes/usar`) entram em um router
`publico` proprio, declarado aqui quando forem criadas.
"""

from fastapi import APIRouter

from assistente.adaptadores.api.rotas import EXIGE_SESSAO, PREFIXO

__all__ = ["router"]

router = APIRouter(prefix=PREFIXO, tags=["pessoas"], dependencies=EXIGE_SESSAO)
