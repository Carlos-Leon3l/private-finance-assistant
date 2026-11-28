"""Adaptadores de IA: LM Studio (real) e IA falsa (testes)."""

from assistente.adaptadores.ia.falsa import ClassificadorFalso
from assistente.adaptadores.ia.lmstudio import ClassificadorLMStudio

__all__ = ["ClassificadorFalso", "ClassificadorLMStudio"]
