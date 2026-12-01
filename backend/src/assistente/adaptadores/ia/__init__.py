"""Adaptadores de IA: LM Studio / OpenAI-compativel (real) e IA falsa (testes)."""

from assistente.adaptadores.ia.falsa import ClassificadorFalso
from assistente.adaptadores.ia.lmstudio import (
    ClassificadorLMStudio,
    ClassificadorOpenAICompativel,
)

__all__ = ["ClassificadorFalso", "ClassificadorLMStudio", "ClassificadorOpenAICompativel"]
