"""GET /perfis: so os nomes dos perfis CSV (sem conteudo nem caminho)."""

import os

import pytest
from apoio_acesso import cliente_autenticado, senhas_rapidas
from apoio_api import EXEMPLOS, V1

from assistente.adaptadores.api import criar_app
from assistente.adaptadores.ia import ClassificadorFalso
from assistente.adaptadores.leitores import listar_perfis
from assistente.config import carregar_config

CONTEUDO_SECRETO = "# conteudo-que-nunca-pode-sair\n"


def _cliente(tmp_path, pasta_perfis):
    config = carregar_config(
        {
            "ASSISTENTE_DB_PATH": str(tmp_path / "api.db"),
            "ASSISTENTE_SEGREDO": "segredo-de-teste",
            "ASSISTENTE_PERFIS_DIR": str(pasta_perfis),
        }
    )
    return cliente_autenticado(criar_app(config, ia=ClassificadorFalso(), senhas=senhas_rapidas()))


def test_exemplos(cliente):
    r = cliente.get(f"{V1}/perfis")
    assert r.status_code == 200
    assert r.json() == {"nomes": ["exemplo"]}
    assert str(EXEMPLOS) not in r.text


def test_filtra_ocultos_invalidos_subpastas(tmp_path):
    pasta = tmp_path / "perfis"
    pasta.mkdir()
    for nome in (
        "nubank.toml",
        "Banco-2.toml",
        "inter_pj.toml",
        ".oculto.toml",
        "_rascunho.toml",
        "com espaco.toml",
        "acentuação.toml",
        "x" * 65 + ".toml",
        "notas.txt",
        "duplo.toml.bak",
        "MAIUSCULO.TOML",
    ):
        (pasta / nome).write_text(CONTEUDO_SECRETO, encoding="utf-8")
    (pasta / "pasta.toml").mkdir()
    (pasta / "sub").mkdir()
    (pasta / "sub" / "escondido.toml").write_text(CONTEUDO_SECRETO, encoding="utf-8")

    with _cliente(tmp_path, pasta) as c:
        r = c.get(f"{V1}/perfis")
    assert r.status_code == 200
    assert r.json() == {"nomes": ["Banco-2", "inter_pj", "nubank"]}
    assert "conteudo-que-nunca" not in r.text
    assert str(tmp_path) not in r.text and "perfis" not in r.text.replace('"nomes"', "")


def test_ignora_link_simbolico(tmp_path):
    pasta = tmp_path / "perfis"
    pasta.mkdir()
    fora = tmp_path / "fora.toml"
    fora.write_text(CONTEUDO_SECRETO, encoding="utf-8")
    (pasta / "real.toml").write_text(CONTEUDO_SECRETO, encoding="utf-8")
    try:
        os.symlink(fora, pasta / "link.toml")
    except (OSError, NotImplementedError):
        pytest.skip("sem permissao para criar link simbolico neste sistema")
    assert listar_perfis(pasta) == ["real"]


def test_pasta_inexistente_lista_vazia(tmp_path):
    with _cliente(tmp_path, tmp_path / "nao-existe") as c:
        r = c.get(f"{V1}/perfis")
    assert r.status_code == 200
    assert r.json() == {"nomes": []}


def test_caminho_que_e_arquivo_lista_vazia(tmp_path):
    arquivo = tmp_path / "perfis.toml"
    arquivo.write_text(CONTEUDO_SECRETO, encoding="utf-8")
    assert listar_perfis(arquivo) == []
