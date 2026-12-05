"""Adaptador Argon2id e gerador de codigos (RF-04, RNF-01)."""

import hashlib
import logging
import threading
import time

import pytest

from assistente.adaptadores.seguranca import GeradorCodigosSeguros, GeradorSenhas
from assistente.dominio.acesso import (
    ALFABETO_CODIGO,
    SENHA_MAX,
    hash_codigo,
    normalizar_codigo,
)

PREFIXO = "$argon2id$v=19$m=65536,t=5,p=1$"
MARCADOR = "SenhaMarcadora-7f3a9c"


@pytest.fixture(scope="module")
def padrao() -> GeradorSenhas:
    return GeradorSenhas()


@pytest.fixture(scope="module")
def hash_marcador(padrao: GeradorSenhas) -> str:
    return padrao.gerar_hash(MARCADOR)


@pytest.fixture
def barato() -> GeradorSenhas:
    """Parametros minimos: so para testes de comportamento rapidos."""
    return GeradorSenhas(time_cost=1, memory_cost=8, parallelism=1)


def test_hash_tem_prefixo_argon2id_padrao(hash_marcador: str) -> None:
    assert hash_marcador.startswith(PREFIXO)
    assert MARCADOR not in hash_marcador


def test_verificar_confere_e_recusa(padrao: GeradorSenhas, hash_marcador: str) -> None:
    assert padrao.verificar(hash_marcador, MARCADOR) is True
    assert padrao.verificar(hash_marcador, MARCADOR + "x") is False
    assert padrao.precisa_rehash(hash_marcador) is False


def test_hash_ficticio_gerado_no_init_com_parametros_padrao(padrao: GeradorSenhas) -> None:
    assert padrao._hash_ficticio.startswith(PREFIXO)
    assert padrao.precisa_rehash(padrao._hash_ficticio) is False
    assert padrao.verificar_ficticio(MARCADOR) is False


def test_ficticio_pronto_antes_do_primeiro_login(monkeypatch) -> None:
    """O 1o login inexistente nao gera hash: so verifica (mesmo custo dos demais)."""
    gerador = GeradorSenhas(time_cost=2, memory_cost=8, parallelism=1)
    assert gerador._hash_ficticio.startswith("$argon2id$v=19$m=8,t=2,p=1$")
    chamadas: list[str] = []
    original_hash = gerador._hasher.hash
    original_verify = gerador._hasher.verify

    class Espiao:
        time_cost, memory_cost, parallelism = 2, 8, 1

        def hash(self, senha: str) -> str:
            chamadas.append("hash")
            return original_hash(senha)

        def verify(self, h: str, senha: str) -> bool:
            chamadas.append("verify")
            return original_verify(h, senha)

    gerador._hasher = Espiao()  # type: ignore[assignment]
    assert gerador.verificar_ficticio(MARCADOR) is False
    assert gerador.verificar(None, MARCADOR) is False
    assert chamadas == ["verify", "verify"]


def test_time_cost_configuravel() -> None:
    gerador = GeradorSenhas(time_cost=2, memory_cost=8, parallelism=1)
    h = gerador.gerar_hash(MARCADOR)
    assert h.startswith("$argon2id$v=19$m=8,t=2,p=1$")
    assert gerador.verificar(h, MARCADOR) is True
    outro = GeradorSenhas(time_cost=3, memory_cost=8, parallelism=1)
    assert outro.precisa_rehash(h) is True
    assert outro.verificar(h, MARCADOR) is True  # hash antigo ainda confere


def test_salt_aleatorio(barato: GeradorSenhas) -> None:
    assert barato.gerar_hash(MARCADOR) != barato.gerar_hash(MARCADOR)


def test_nfc_antes_do_hash(barato: GeradorSenhas) -> None:
    h = barato.gerar_hash("café com leite")
    assert barato.verificar(h, "café com leite") is True


@pytest.mark.parametrize(
    "hash_invalido",
    [None, "", "texto qualquer", "$argon2id$v=19$m=8,t=1,p=1$quebrado", "$2b$12$abc", 42],
)
def test_hash_invalido_devolve_falso_sem_excecao(barato: GeradorSenhas, hash_invalido) -> None:
    assert barato.verificar(hash_invalido, MARCADOR) is False


def test_hash_invalido_usa_o_ficticio(barato: GeradorSenhas, monkeypatch) -> None:
    chamadas: list[str] = []
    original = barato._verificar_contra_ficticio

    def espiao(senha: str) -> None:
        chamadas.append("x")
        original(senha)

    monkeypatch.setattr(barato, "_verificar_contra_ficticio", espiao)
    assert barato.verificar(None, MARCADOR) is False
    assert barato.verificar("$argon2id$v=19$m=8,t=1,p=1$quebrado", MARCADOR) is False
    assert len(chamadas) == 2


def test_senha_nao_str_nao_levanta(barato: GeradorSenhas) -> None:
    h = barato.gerar_hash(MARCADOR)
    assert barato.verificar(h, None) is False  # type: ignore[arg-type]
    with pytest.raises(TypeError) as exc:
        barato.gerar_hash(None)  # type: ignore[arg-type]
    assert MARCADOR not in str(exc.value)


def test_precisa_rehash(padrao: GeradorSenhas, barato: GeradorSenhas) -> None:
    fraco = barato.gerar_hash(MARCADOR)
    assert padrao.precisa_rehash(fraco) is True
    assert padrao.precisa_rehash("nao e hash") is True


def test_parametros_fora_do_padrao_geram_ficticio_proprio(barato: GeradorSenhas) -> None:
    assert barato._hash_ficticio.startswith("$argon2id$v=19$m=8,t=1,p=1$")
    assert barato.verificar_ficticio(MARCADOR) is False


def test_senha_acima_de_128_code_points(barato: GeradorSenhas) -> None:
    longa = "😀" * (SENHA_MAX + 1)
    limite = "😀" * SENHA_MAX
    with pytest.raises(ValueError) as exc:
        barato.gerar_hash(longa)
    assert "😀" not in str(exc.value)
    h = barato.gerar_hash(limite)
    assert barato.verificar(h, limite) is True
    assert barato.verificar(h, longa) is False
    assert barato.verificar(h, "x" * 1_000_000) is False
    assert barato.verificar_ficticio(longa) is False


def test_limite_conta_code_points_apos_nfc(barato: GeradorSenhas) -> None:
    nfd = "é" * SENHA_MAX  # 256 code points em NFD, 128 em NFC
    h = barato.gerar_hash(nfd)
    assert barato.verificar(h, "é" * SENHA_MAX) is True


def test_repr_nao_expoe_segredos(barato: GeradorSenhas) -> None:
    barato.verificar_ficticio(MARCADOR)
    assert "$argon2" not in repr(barato)


def test_nada_vai_para_o_log(barato: GeradorSenhas, caplog) -> None:
    caplog.set_level(logging.DEBUG)
    h = barato.gerar_hash(MARCADOR)
    barato.verificar(h, MARCADOR)
    barato.verificar(None, MARCADOR)
    barato.verificar("$argon2id$quebrado", MARCADOR)
    texto = caplog.text
    assert MARCADOR not in texto
    assert h not in texto


def test_semaforo_limita_duas_verificacoes_simultaneas(barato: GeradorSenhas) -> None:
    ativos = 0
    pico = 0
    trava = threading.Lock()

    class HasherLento:
        time_cost = memory_cost = parallelism = 1

        def verify(self, _hash: str, _senha: str) -> bool:
            nonlocal ativos, pico
            with trava:
                ativos += 1
                pico = max(pico, ativos)
            time.sleep(0.05)
            with trava:
                ativos -= 1
            return True

        def hash(self, _senha: str) -> str:
            return self.verify("", "") and "$argon2id$falso"

    barato._hasher = HasherLento()  # type: ignore[assignment]
    threads = [
        threading.Thread(target=barato.verificar, args=("$argon2id$x", "s")) for _ in range(4)
    ] + [threading.Thread(target=barato.gerar_hash, args=("s",)) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert pico == 2


def test_codigo_gerado() -> None:
    gerador = GeradorCodigosSeguros()
    codigos = {gerador.novo_codigo() for _ in range(200)}
    assert len(codigos) == 200
    for c in codigos:
        assert len(c) == 12
        assert set(c) <= set(ALFABETO_CODIGO)
        assert normalizar_codigo(c) == c
        assert hash_codigo(c) == hashlib.sha256(c.encode()).hexdigest()


def test_token_de_sessao() -> None:
    gerador = GeradorCodigosSeguros()
    token = gerador.novo_token()
    assert len(token) >= 43  # 32 bytes em base64url
    assert token != gerador.novo_token()
    assert gerador.hash_token(token) == hashlib.sha256(token.encode()).hexdigest()
