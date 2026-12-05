"""Adaptadores de IA: LM Studio / OpenAI-compativel (real) e IA falsa (testes)."""

from assistente.adaptadores.ia.falsa import ClassificadorFalso, RedatorFalso
from assistente.adaptadores.ia.lmstudio import (
    ClassificadorLMStudio,
    ClassificadorOpenAICompativel,
)
from assistente.adaptadores.ia.redator_lmstudio import RedatorLMStudio

__all__ = [
    "ClassificadorFalso",
    "ClassificadorLMStudio",
    "ClassificadorOpenAICompativel",
    "RedatorFalso",
    "RedatorLMStudio",
]
