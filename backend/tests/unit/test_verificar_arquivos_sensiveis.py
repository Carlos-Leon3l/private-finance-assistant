"""`scripts/verificar_arquivos_sensiveis.py`: trava de pre-commit contra extratos e segredos."""

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "verificar_arquivos_sensiveis.py"


@pytest.fixture(scope="module")
def verificar():
    spec = importlib.util.spec_from_file_location("verificar_sensiveis_script", SCRIPT)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo.main


@pytest.mark.parametrize(
    "caminho",
    [
        "extrato.csv",
        "Extrato_Novembro.CSV",
        "frontend/extrato.tsv",
        "fatura.xlsx",
        "backend/planilha.xls",
        "contas.ods",
        "extrato-banco.pdf",
        "backend/extrato.ofx",
        "extrato.qfx",
        "dados/real/assistente.db",
        "backend/exemplos/dev.db",
        "backend/exemplos/dev.db.segredo",
        "backend/exemplos/dev.db.antes-0007.bak",
        "assistente.db.antes-0007.BAK",
        "assistente.db.antes-0007.bak.tmp",
        "backend/.env",
        ".env.local",
        "chave.pem",
        "rodar_real.bat",
        # Fora da pasta de exemplos nao vale a excecao, mesmo com nome parecido.
        "backend/exemplos_reais/extrato.csv",
        "outro/backend/exemplos/extrato.csv",
    ],
)
def test_bloqueia_sensiveis(verificar, caminho, capsys):
    assert verificar([caminho]) == 1
    assert "BLOQUEADO" in capsys.readouterr().out


@pytest.mark.parametrize(
    "caminho",
    [
        "backend/exemplos/extrato_exemplo.csv",
        "backend/exemplos/extrato_exemplo.ofx",
        "backend/exemplos/perfis_csv/exemplo.toml",
        "backend\\exemplos\\extrato_exemplo.csv",
        "backend/src/assistente/adaptadores/leitores/csv.py",
        "frontend/src/nucleo/dominio/dinheiro.ts",
        "README.md",
    ],
)
def test_permite_codigo_e_exemplos_ficticios(verificar, caminho):
    assert verificar([caminho]) == 0


def test_mensagem_nao_revela_conteudo(verificar, capsys):
    verificar(["extrato.csv", "README.md"])
    saida = capsys.readouterr().out
    assert "extrato.csv" in saida
    assert "README.md" not in saida


def test_copias_de_seguranca_fora_do_git():
    """As copias `.antes-NNNN.bak` das migracoes tem o mesmo conteudo do banco."""
    gitignore = Path(__file__).resolve().parents[3] / ".gitignore"
    linhas = gitignore.read_text(encoding="utf-8").splitlines()
    assert "*.bak" in linhas
    assert "*.bak.tmp" in linhas
