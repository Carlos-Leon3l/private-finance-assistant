"""Regra hexagonal: dominio <- portas <- aplicacao; nunca o contrario.

`dominio`, `portas` e `aplicacao` nao podem importar `assistente.adaptadores`
(nem os pontos de entrada `api`/`worker`). Quem monta o app injeta os adaptadores.
"""

import ast
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[2] / "src" / "assistente"
CAMADAS_INTERNAS = ("dominio", "portas", "aplicacao")
PROIBIDOS = ("assistente.adaptadores", "assistente.api", "assistente.worker")


def _importados(arquivo: Path) -> set[str]:
    nomes: set[str] = set()
    for no in ast.walk(ast.parse(arquivo.read_text(encoding="utf-8"))):
        if isinstance(no, ast.Import):
            nomes.update(a.name for a in no.names)
        elif isinstance(no, ast.ImportFrom) and no.module and no.level == 0:
            nomes.add(no.module)
    return nomes


ARQUIVOS = sorted(p for c in CAMADAS_INTERNAS for p in (RAIZ / c).rglob("*.py"))


def test_ha_arquivos_para_verificar() -> None:
    assert len(ARQUIVOS) >= 10


@pytest.mark.parametrize("arquivo", ARQUIVOS, ids=lambda p: p.relative_to(RAIZ).as_posix())
def test_camada_interna_nao_importa_adaptadores(arquivo: Path) -> None:
    ruins = sorted(
        n for n in _importados(arquivo) if any(n == x or n.startswith(x + ".") for x in PROIBIDOS)
    )
    assert not ruins, f"{arquivo.relative_to(RAIZ)} importa {ruins}"
