"""Regras de acesso do dominio (RF-04/RF-07), guiadas pela tabela compartilhada."""

import hashlib
import json
from pathlib import Path

import pytest

from assistente.dominio.acesso import (
    ALFABETO_CODIGO,
    ErroValidacaoAcesso,
    EstadoUsuario,
    Papel,
    formatar_codigo,
    hash_codigo,
    normalizar_codigo,
    validar_login,
    validar_nome,
    validar_senha,
)

CASOS_JSON = Path(__file__).resolve().parents[2] / "fixtures" / "acesso" / "casos_validacao.json"
CASOS = json.loads(CASOS_JSON.read_text(encoding="utf-8"))["casos"]
MARCADOR = "SenhaMarcadora-7f3a9c"


def _aplicar(caso: dict) -> str:
    campo = caso["campo"]
    if campo == "login":
        return validar_login(caso["entrada"])
    if campo == "nome":
        return validar_nome(caso["entrada"])
    if campo == "senha":
        return validar_senha(caso["entrada"], caso["login"])
    if campo == "codigo":
        return normalizar_codigo(caso["entrada"])
    raise AssertionError(f"campo desconhecido: {campo}")


def test_tabela_tem_casos_suficientes_e_ids_unicos() -> None:
    assert len(CASOS) >= 15
    ids = [c["id"] for c in CASOS]
    assert len(ids) == len(set(ids))
    for c in CASOS:
        assert ("esperado" in c) != ("erro" in c), c["id"]


@pytest.mark.parametrize("caso", CASOS, ids=lambda c: c["id"])
def test_casos_validacao(caso: dict) -> None:
    if "erro" in caso:
        with pytest.raises(ErroValidacaoAcesso) as exc:
            _aplicar(caso)
        assert exc.value.codigo == caso["erro"]
    else:
        assert _aplicar(caso) == caso["esperado"]


def test_erro_nao_ecoa_a_senha() -> None:
    for senha, login in ((MARCADOR[:9], "ana"), (MARCADOR * 10, "ana"), (MARCADOR, MARCADOR)):
        with pytest.raises(ErroValidacaoAcesso) as exc:
            validar_senha(senha, login)
        texto = f"{exc.value!s} {exc.value!r} {exc.value.args}"
        assert MARCADOR[:9] not in texto


def test_erro_de_login_nao_ecoa_entrada() -> None:
    with pytest.raises(ErroValidacaoAcesso) as exc:
        validar_login("login com espaco MARCA")
    assert "MARCA" not in repr(exc.value)
    assert str(exc.value) == "login_invalido"


def test_codigo_de_erro_desconhecido_e_recusado() -> None:
    with pytest.raises(ValueError):
        ErroValidacaoAcesso("qualquer_coisa")


@pytest.mark.parametrize("valor", [None, 123, b"ana"])
def test_tipos_invalidos(valor: object) -> None:
    with pytest.raises(ErroValidacaoAcesso):
        validar_login(valor)
    with pytest.raises(ErroValidacaoAcesso):
        validar_nome(valor)
    with pytest.raises(ErroValidacaoAcesso):
        validar_senha(valor, "ana")
    with pytest.raises(ErroValidacaoAcesso):
        normalizar_codigo(valor)


def test_nome_com_caractere_de_controle() -> None:
    with pytest.raises(ErroValidacaoAcesso) as exc:
        validar_nome("Ana\x00")
    assert exc.value.codigo == "nome_invalido"


def test_papeis_e_estados() -> None:
    assert {p.value for p in Papel} == {"admin", "membro"}
    assert {e.value for e in EstadoUsuario} == {"pendente", "ativo", "desativado"}


def test_alfabeto_crockford() -> None:
    assert len(ALFABETO_CODIGO) == 32
    assert len(set(ALFABETO_CODIGO)) == 32
    assert not set("ILOU") & set(ALFABETO_CODIGO)


def test_formatar_codigo() -> None:
    assert formatar_codigo("abcdefghjkmn") == "ABCD-EFGH-JKMN"
    assert formatar_codigo("ABCD-EFGH-JKMN") == "ABCD-EFGH-JKMN"


def test_codigo_muito_longo_e_recusado_sem_processar() -> None:
    with pytest.raises(ErroValidacaoAcesso):
        normalizar_codigo("-" * 10_000)


def test_hash_codigo_e_sha256_do_normalizado() -> None:
    esperado = hashlib.sha256(b"ABCDEFGHJKMN").hexdigest()
    assert hash_codigo("abcd-efgh-jkmn") == esperado
    assert hash_codigo(" ABCD EFGH JKMN ") == esperado
    assert hash_codigo("ABCDEFGHJKMN") == esperado
    with pytest.raises(ErroValidacaoAcesso):
        hash_codigo("curto")
