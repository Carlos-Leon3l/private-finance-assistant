"""Carregamento e validacao do perfil TOML de CSV (RF-02). Somente dados falsos."""

from pathlib import Path

import pytest

from assistente.adaptadores.leitores.perfil_csv import (
    PerfilCsv,
    PerfilInvalido,
    PerfilNaoEncontrado,
    carregar_perfil,
)

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"

BASE = """
separador = ";"
encoding = "utf-8"
formato_data = "%d/%m/%Y"
[colunas]
data = "Data"
descricao = "Descricao"
"""


def gravar(pasta: Path, nome: str, texto: str) -> Path:
    caminho = pasta / f"{nome}.toml"
    caminho.write_text(texto, encoding="utf-8")
    return caminho


def test_carrega_perfil_de_exemplo():
    perfil = carregar_perfil("exemplo", EXEMPLOS / "perfis_csv")
    assert perfil == PerfilCsv(
        data="Data",
        descricao="Descrição",
        valor="Valor",
        saldo="Saldo",
        separador=";",
        encoding="utf-8-sig",
        formato_data="%d/%m/%Y",
        decimal=",",
        milhar=".",
        pular_linhas=0,
        tem_cabecalho=True,
    )


def test_carrega_debito_credito_com_padroes(tmp_path):
    gravar(tmp_path, "banco_ficticio", BASE + 'debito = "D"\ncredito = "C"\n')
    perfil = carregar_perfil("banco_ficticio", tmp_path)
    assert (perfil.debito, perfil.credito, perfil.valor) == ("D", "C", None)
    assert (perfil.decimal, perfil.milhar, perfil.pular_linhas) == (",", ".", 0)


@pytest.mark.parametrize(
    "nome",
    [
        "../segredo",
        "..",
        "a/b",
        "a\\b",
        "/etc/passwd",
        "C:\\perfil",
        "c:perfil",
        "exemplo.toml",
        "",
        " exemplo",
        "exemplo\n",  # `$` aceitaria; exige fullmatch
        "ok\n",
        "x" * 65,
    ],
)
def test_nome_com_caminho_e_rejeitado(tmp_path, nome):
    interna = tmp_path / "perfis"
    interna.mkdir()
    gravar(tmp_path, "segredo", BASE + 'valor = "V"\n')  # fora da pasta de perfis
    with pytest.raises(PerfilInvalido) as erro:
        carregar_perfil(nome, interna)
    assert not isinstance(erro.value, PerfilNaoEncontrado)


def test_perfil_inexistente(tmp_path):
    with pytest.raises(PerfilNaoEncontrado):
        carregar_perfil("nao_existe", tmp_path)


@pytest.mark.parametrize(
    "extra",
    [
        'valor = "V"\ndebito = "D"\ncredito = "C"\n',  # valor E debito/credito
        "",  # nem valor nem debito/credito
        'debito = "D"\n',  # debito sem credito
        'valor = "Data"\n',  # coluna repetida
        "valor = 3\n",  # numero com cabecalho
        'valor = "V"\ndesconhecida = "x"\n',  # chave desconhecida em [colunas]
    ],
)
def test_colunas_invalidas(tmp_path, extra):
    gravar(tmp_path, "p", BASE + extra)
    with pytest.raises(PerfilInvalido):
        carregar_perfil("p", tmp_path)


@pytest.mark.parametrize(
    ("chave", "valor"),
    [
        ("encoding", '"cp1252"'),
        ("separador", '";;"'),
        ("separador", '""'),
        ("formato_data", '"%d/%m/%Y %H:%M"'),
        ("formato_data", '"%d/%m"'),
        ("decimal", '";"'),
        ("milhar", '","'),  # igual ao decimal padrao
        ("pular_linhas", "-1"),
        ("pular_linhas", '"2"'),
        ("tem_cabecalho", '"sim"'),
        ("chave_nova", "1"),
    ],
)
def test_chaves_gerais_invalidas(tmp_path, chave, valor):
    texto = f"{chave} = {valor}\n" + BASE.replace(f"\n{chave} =", f"\n#{chave} =") + 'valor = "V"\n'
    gravar(tmp_path, "p", texto)
    with pytest.raises(PerfilInvalido):
        carregar_perfil("p", tmp_path)


def test_toml_quebrado(tmp_path):
    gravar(tmp_path, "p", "separador = SENTINELA7731\n[colunas\n")
    with pytest.raises(PerfilInvalido) as erro:
        carregar_perfil("p", tmp_path)
    assert erro.value.__context__ is None and erro.value.__cause__ is None
    assert "SENTINELA7731" not in str(erro.value)


def test_sem_tabela_colunas(tmp_path):
    gravar(tmp_path, "p", 'separador = ";"\n')
    with pytest.raises(PerfilInvalido):
        carregar_perfil("p", tmp_path)


def test_sem_cabecalho_exige_numero_de_coluna():
    with pytest.raises(PerfilInvalido):
        PerfilCsv(data="Data", descricao="Desc", valor="Valor", tem_cabecalho=False)
    perfil = PerfilCsv(data=1, descricao=2, valor=3, tem_cabecalho=False)
    assert perfil.colunas_usadas() == {"data": 1, "descricao": 2, "valor": 3}
