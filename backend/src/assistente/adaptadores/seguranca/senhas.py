"""Adaptador Argon2id (RF-04): hash, verificacao em tempo constante e rehash.

- Parametros: Argon2id, m=65536 KiB (64 MiB), t=3, p=1.
- `verificar` nunca levanta excecao: hash ausente/invalido devolve False depois de
  verificar contra o hash ficticio fixo, para o tempo nao revelar se o login existe.
- Um semaforo limita a 2 operacoes Argon2 simultaneas (64 MiB cada).
- Nada aqui registra log; nenhuma mensagem contem senha ou hash.
"""

import secrets
import threading
import unicodedata

from argon2 import PasswordHasher, Type
from argon2.exceptions import Argon2Error, InvalidHashError, VerifyMismatchError

_ERROS_ARGON2 = (Argon2Error, InvalidHashError, ValueError, TypeError)

__all__ = [
    "HASH_FICTICIO",
    "MAX_SIMULTANEAS",
    "MEMORY_COST",
    "PARALLELISM",
    "TIME_COST",
    "GeradorSenhas",
]

TIME_COST = 3
MEMORY_COST = 65536
PARALLELISM = 1
MAX_SIMULTANEAS = 2

# Hash de uma senha aleatoria descartada (ninguem a conhece), com os parametros padrao.
# Usado so para gastar o mesmo tempo quando o login nao existe.
HASH_FICTICIO = (
    "$argon2id$v=19$m=65536,t=3,p=1$/ovKJp2BFdrVfcfKv7t66A"
    "$+B02BU/X1nGnBBqS6SR7rzFR9hbrlb5xurrABE05V0U"
)
_PREFIXO_PADRAO = f"$argon2id$v=19$m={MEMORY_COST},t={TIME_COST},p={PARALLELISM}$"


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
        prefixo = f"$argon2id$v=19$m={memory_cost},t={time_cost},p={parallelism}$"
        self._hash_ficticio: str | None = HASH_FICTICIO if prefixo == _PREFIXO_PADRAO else None
        self._trava_ficticio = threading.Lock()

    def __repr__(self) -> str:
        p = self._hasher
        return f"GeradorSenhas(t={p.time_cost}, m={p.memory_cost}, p={p.parallelism})"

    def gerar_hash(self, senha: str) -> str:
        if not isinstance(senha, str):
            raise TypeError("senha deve ser str")
        with self._semaforo:
            return self._hasher.hash(_nfc(senha))

    def verificar(self, hash_senha: str | None, senha: str) -> bool:
        if not isinstance(senha, str):
            senha = ""
        if not isinstance(hash_senha, str) or not hash_senha.startswith("$argon2id$"):
            self.verificar_ficticio(senha)
            return False
        try:
            with self._semaforo:
                return self._hasher.verify(hash_senha, _nfc(senha))
        except VerifyMismatchError:
            return False
        except _ERROS_ARGON2:
            # Hash corrompido: falha rapida revelaria algo; gasta o tempo normal.
            self.verificar_ficticio(senha)
            return False

    def verificar_ficticio(self, senha: str) -> bool:
        if not isinstance(senha, str):
            senha = ""
        ficticio = self._obter_ficticio()
        try:
            with self._semaforo:
                self._hasher.verify(ficticio, _nfc(senha))
        except _ERROS_ARGON2:
            pass
        return False

    def precisa_rehash(self, hash_senha: str) -> bool:
        try:
            return self._hasher.check_needs_rehash(hash_senha)
        except _ERROS_ARGON2:
            return True

    def _obter_ficticio(self) -> str:
        # Parametros fora do padrao (calibrador): gera uma vez, com os mesmos parametros.
        if self._hash_ficticio is None:
            with self._trava_ficticio:
                if self._hash_ficticio is None:
                    self._hash_ficticio = self.gerar_hash(secrets.token_urlsafe(32))
        return self._hash_ficticio


def _nfc(senha: str) -> str:
    return unicodedata.normalize("NFC", senha)
