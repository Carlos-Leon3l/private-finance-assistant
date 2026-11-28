"""Fixtures compartilhadas. Somente dados falsos."""

import pytest

from assistente.dominio.categoria import CATEGORIAS_PADRAO, Categoria


@pytest.fixture
def categorias_por_id() -> dict[int, Categoria]:
    """Categorias padrao com ids sequenciais (1..N), como apos o seed."""
    return {
        i: Categoria(id=i, nome=s.nome, tipo=s.tipo, padrao=True, protegida=s.protegida)
        for i, s in enumerate(CATEGORIAS_PADRAO, start=1)
    }


@pytest.fixture
def id_categoria(categorias_por_id: dict[int, Categoria]) -> dict[str, int]:
    """Mapa nome -> id das categorias padrao."""
    return {c.nome: i for i, c in categorias_por_id.items()}
