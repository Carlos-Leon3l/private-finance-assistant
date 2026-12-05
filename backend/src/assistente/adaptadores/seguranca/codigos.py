"""Geracao de codigos e tokens com `secrets` (RNF-01). O banco guarda so o sha256."""

import hashlib
import secrets

from assistente.dominio.acesso import ALFABETO_CODIGO, TAMANHO_CODIGO

__all__ = ["GeradorCodigosSeguros"]

_BYTES_TOKEN = 32  # 256 bits


class GeradorCodigosSeguros:
    """Implementa `portas.senhas.GeradorCodigos`."""

    def novo_codigo(self) -> str:
        # 12 x 5 bits = 60 bits; `secrets.choice` e uniforme (sem vies de modulo).
        return "".join(secrets.choice(ALFABETO_CODIGO) for _ in range(TAMANHO_CODIGO))

    def novo_token(self) -> str:
        return secrets.token_urlsafe(_BYTES_TOKEN)

    def hash_token(self, token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()
