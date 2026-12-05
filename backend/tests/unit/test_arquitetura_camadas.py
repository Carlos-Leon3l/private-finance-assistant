"""Regra hexagonal: dominio <- portas <- aplicacao; nunca o contrario.

`dominio`, `portas` e `aplicacao` nao podem importar `assistente.adaptadores`
(nem os pontos de entrada `api`/`worker`). Quem monta o app injeta os adaptadores.
"""

import ast
import sys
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


# Dominio e puro: so stdlib e o proprio dominio (ex.: `dominio/acesso.py` sem argon2).
ARQUIVOS_DOMINIO = sorted((RAIZ / "dominio").rglob("*.py"))


@pytest.mark.parametrize("arquivo", ARQUIVOS_DOMINIO, ids=lambda p: p.relative_to(RAIZ).as_posix())
def test_dominio_so_usa_stdlib(arquivo: Path) -> None:
    ruins = sorted(
        n
        for n in _importados(arquivo)
        if n.split(".")[0] not in sys.stdlib_module_names
        and not (n == "assistente.dominio" or n.startswith("assistente.dominio."))
    )
    assert not ruins, f"{arquivo.relative_to(RAIZ)} importa {ruins}"


# `seguranca` e adaptador: argon2 so entra por `adaptadores/seguranca`, e o adaptador
# nao depende de outros adaptadores nem dos pontos de entrada.
SEGURANCA = RAIZ / "adaptadores" / "seguranca"
ARQUIVOS_SEGURANCA = sorted(SEGURANCA.rglob("*.py"))


def test_seguranca_existe() -> None:
    assert (SEGURANCA / "senhas.py").is_file()
    assert (RAIZ / "portas" / "senhas.py").is_file()


@pytest.mark.parametrize(
    "arquivo",
    sorted(RAIZ.rglob("*.py")),
    ids=lambda p: p.relative_to(RAIZ).as_posix(),
)
def test_argon2_so_no_adaptador_de_seguranca(arquivo: Path) -> None:
    if SEGURANCA in arquivo.parents:
        return
    ruins = sorted(n for n in _importados(arquivo) if n.split(".")[0] == "argon2")
    assert not ruins, f"{arquivo.relative_to(RAIZ)} importa {ruins}"


@pytest.mark.parametrize(
    "arquivo", ARQUIVOS_SEGURANCA, ids=lambda p: p.relative_to(RAIZ).as_posix()
)
def test_seguranca_nao_importa_outros_adaptadores(arquivo: Path) -> None:
    ruins = sorted(
        n
        for n in _importados(arquivo)
        if (
            n.startswith("assistente.adaptadores.")
            and not n.startswith("assistente.adaptadores.seguranca")
        )
        or n.split(".")[:2] in (["assistente", "api"], ["assistente", "worker"])
    )
    assert not ruins, f"{arquivo.relative_to(RAIZ)} importa {ruins}"
