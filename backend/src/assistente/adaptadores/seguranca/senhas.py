"""Adaptador Argon2id (RF-04): hash, verificacao em tempo constante e rehash.

- Parametros: Argon2id, m=65536 KiB (64 MiB), t=5 (configuravel por
  `Config.argon2_tempo`), p=1. Hashes com outros parametros sao regravados no login
  (`precisa_rehash`).
- `verificar` nunca levanta excecao: hash ausente/invalido devolve False depois de
  verificar contra o hash ficticio, para o tempo nao revelar se o login existe. O
  ficticio e gerado no `__init__` com os parametros efetivos (o primeiro login
  inexistente custa o mesmo que os demais).
- Senhas com mais de 128 code points (apos NFC) sao recusadas aqui tambem, sem
  depender so do dominio: `gerar_hash` levanta `ValueError` e `verificar` devolve False.
- Um semaforo limita a 2 operacoes Argon2 simultaneas (64 MiB cada).
- Nada aqui registra log; nenhuma mensagem contem senha ou hash.
"""

import secrets
import threading
import unicodedata

from argon2 import PasswordHasher, Type
from argon2.exceptions import Argon2Error, InvalidHashError, VerifyMismatchError

from assistente.dominio.acesso import SENHA_MAX

__all__ = [
    "MAX_SIMULTANEAS",
    "MEMORY_COST",
    "PARALLELISM",
    "TIME_COST",
    "GeradorSenhas",
]

TIME_COST = 5
MEMORY_COST = 65536
PARALLELISM = 1
MAX_SIMULTANEAS = 2

_ERROS_ARGON2 = (Argon2Error, InvalidHashError, ValueError, TypeError)


class GeradorSenhas:
    """Implementa `portas.senhas.ServicoSenhas` com argon2-cffi."""

    def __init__(
        self,
        *,
        time_cost: int = TIME_COST,
        memory_cost: int = MEMORY_COST,
        parallelism: int = PARALLELISM,
        max_simultaneas: int = MAX_SIMULTANEAS,
    ) -> None:
        self._hasher = PasswordHasher(
            time_cost=time_cost,
            memory_cost=memory_cost,
            parallelism=parallelism,
            type=Type.ID,
        )
        self._semaforo = threading.BoundedSemaphore(max_simultaneas)
        # Senha aleatoria descartada: ninguem a conhece. Mesmos parametros dos hashes reais.
        self._hash_ficticio = self._hasher.hash(secrets.token_urlsafe(32))

    def __repr__(self) -> str:
        p = self._hasher
        return f"GeradorSenhas(t={p.time_cost}, m={p.memory_cost}, p={p.parallelism})"

    def gerar_hash(self, senha: str) -> str:
        if not isinstance(senha, str):
            raise TypeError("senha deve ser str")
        normalizada = _nfc(senha)
        if len(normalizada) > SENHA_MAX:
            raise ValueError("senha_longa")
        with self._semaforo:
            return self._hasher.hash(normalizada)

    def verificar(self, hash_senha: str | None, senha: str) -> bool:
        if not isinstance(senha, str):
            senha = ""
        normalizada = _nfc(senha)
        if len(normalizada) > SENHA_MAX:
            return False
        if not isinstance(hash_senha, str) or not hash_senha.startswith("$argon2id$"):
            self._verificar_contra_ficticio(normalizada)
            return False
        try:
            with self._semaforo:
                return self._hasher.verify(hash_senha, normalizada)
        except VerifyMismatchError:
            return False
        except _ERROS_ARGON2:
            # Hash corrompido: falha rapida revelaria algo; gasta o tempo normal.
            self._verificar_contra_ficticio(normalizada)
            return False

    def verificar_ficticio(self, senha: str) -> bool:
        if not isinstance(senha, str):
            senha = ""
        normalizada = _nfc(senha)
        if len(normalizada) <= SENHA_MAX:
            self._verificar_contra_ficticio(normalizada)
        return False

    def precisa_rehash(self, hash_senha: str) -> bool:
        try:
            return self._hasher.check_needs_rehash(hash_senha)
        except _ERROS_ARGON2:
            return True

    def _verificar_contra_ficticio(self, normalizada: str) -> None:
        try:
            with self._semaforo:
                self._hasher.verify(self._hash_ficticio, normalizada)
        except _ERROS_ARGON2:
            pass


def _nfc(senha: str) -> str:
    return unicodedata.normalize("NFC", senha)
