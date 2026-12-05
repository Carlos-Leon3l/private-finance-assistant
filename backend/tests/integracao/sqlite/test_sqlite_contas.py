"""Identificacao de contas por HMAC (RNF-06). Numeros de conta 100% ficticios."""

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.portas.repositorio import ApelidoDuplicado

NUMERO_A = "98765-4321"
NUMERO_B = "11112-4321"  # mesmo final de A


@pytest.fixture
def banco(tmp_path):
    b = abrir_banco(tmp_path / "t.db", usuario_id=1)
    yield b
    b.fechar()


def test_mesmo_final_numeros_diferentes_gera_duas_contas(banco):
    a = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
    b = banco.contas.obter_ou_criar_conta("0341", NUMERO_B, None)
    assert a.id != b.id
    assert a.numero_mascarado == b.numero_mascarado == "4321"
    assert len(banco.contas.listar_contas()) == 2


def test_mesmo_numero_e_banco_reutiliza_conta(banco):
    a = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
    again = banco.contas.obter_ou_criar_conta(" 0341 ", "987654321", None)
    assert again.id == a.id
    outro_banco = banco.contas.obter_ou_criar_conta("0237", NUMERO_A, None)
    assert outro_banco.id != a.id


def test_apelido_gravado_depois_e_nao_sobrescrito(banco):
    a = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
    assert a.apelido is None
    com_apelido = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, "Principal")
    assert com_apelido.id == a.id and com_apelido.apelido == "Principal"
    mantido = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, "Outro Nome")
    assert mantido.apelido == "Principal"


def test_csv_identifica_pelo_apelido_inclusive_conta_ofx(banco):
    ofx = banco.contas.obter_ou_criar_conta("0341", NUMERO_A, "Principal")
    csv = banco.contas.obter_ou_criar_conta("perfil-x", None, "principal")
    assert csv.id == ofx.id
    nova = banco.contas.obter_ou_criar_conta("perfil-x", None, "Poupanca")
    assert nova.id != ofx.id and nova.numero_mascarado is None
    assert banco.contas.obter_ou_criar_conta("perfil-x", None, "Poupanca").id == nova.id
    with pytest.raises(ValueError):
        banco.contas.obter_ou_criar_conta("perfil-x", None, "  ")


def test_apelido_de_outra_conta_e_recusado(banco):
    banco.contas.obter_ou_criar_conta("0341", NUMERO_A, "Principal")
    with pytest.raises(ApelidoDuplicado):
        banco.contas.obter_ou_criar_conta("0341", NUMERO_B, "Principal")
    assert len(banco.contas.listar_contas()) == 1


def test_numero_completo_nunca_gravado(tmp_path):
    caminho = tmp_path / "t.db"
    with abrir_banco(caminho, usuario_id=1) as banco:
        banco.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
        banco.contas.obter_ou_criar_conta("0341", NUMERO_B, None)
        colunas = {r["name"] for r in banco.conexao.execute("PRAGMA table_info(contas)")}
        assert "numero_completo" not in colunas
    for arquivo in tmp_path.iterdir():
        if not arquivo.name.startswith("t.db") or arquivo.name.endswith(".segredo"):
            continue
        conteudo = arquivo.read_bytes()
        for numero in (NUMERO_A, NUMERO_B, "987654321", "111124321"):
            assert numero.encode() not in conteudo
            assert numero.encode("utf-16-le") not in conteudo


def test_chave_depende_do_segredo(tmp_path):
    with abrir_banco(tmp_path / "a.db", segredo="segredo-um", usuario_id=1) as a:
        a.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
        chave_a = a.conexao.execute("SELECT chave FROM contas").fetchone()[0]
    with abrir_banco(tmp_path / "b.db", segredo="segredo-dois", usuario_id=1) as b:
        b.contas.obter_ou_criar_conta("0341", NUMERO_A, None)
        chave_b = b.conexao.execute("SELECT chave FROM contas").fetchone()[0]
    assert chave_a != chave_b
    assert len(chave_a) == 64


def test_banco_normalizado_na_identidade(banco):
    a = banco.contas.obter_ou_criar_conta("Itaú", NUMERO_A, None)
    b = banco.contas.obter_ou_criar_conta("  ITAU ", NUMERO_A, None)
    assert a.id == b.id
    assert len(banco.contas.listar_contas()) == 1
