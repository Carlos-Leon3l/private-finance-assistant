"""`scripts/exportar_openapi.py`: JSON deterministico e sem servidor; `--verificar`."""

import importlib.util
import json
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "exportar_openapi.py"


@pytest.fixture(scope="module")
def exportar():
    spec = importlib.util.spec_from_file_location("exportar_openapi_script", SCRIPT)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


def test_gera_e_verifica(exportar, tmp_path, capsys):
    saida = tmp_path / "openapi.json"
    assert exportar.main(["--saida", str(saida), "--verificar"]) == 1  # ainda nao existe
    assert exportar.main(["--saida", str(saida)]) == 0
    bruto = saida.read_bytes()
    assert bruto.endswith(b"}\n") and b"\r\n" not in bruto
    esquema = json.loads(bruto)
    assert {"/api/v1/meses", "/api/v1/perfis", "/api/v1/resumo"} <= set(esquema["paths"])
    assert not any("caminho" in p for p in esquema["paths"])
    assert (
        bruto.decode("utf-8")
        == json.dumps(esquema, sort_keys=True, indent=2, ensure_ascii=False) + "\n"
    )
    assert exportar.main(["--saida", str(saida), "--verificar"]) == 0
    assert exportar.gerar_openapi() == exportar.gerar_openapi()  # deterministico

    saida.write_text(bruto.decode("utf-8").replace("/api/v1/meses", "/api/v1/velho"), "utf-8")
    assert exportar.main(["--saida", str(saida), "--verificar"]) == 1
    capsys.readouterr()


def test_arquivo_versionado_em_dia(exportar):
    """`frontend/openapi.json` comitado bate com o contrato atual."""
    assert exportar.main(["--verificar"]) == 0
