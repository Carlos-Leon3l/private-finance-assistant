"""Portas de seguranca (Fase 3a, RF-04 e RNF-01): hash de senha e geracao de codigos.

A aplicacao valida a senha no dominio (`dominio.acesso.validar_senha`) antes de pedir
o hash. Os adaptadores nunca registram nem devolvem a senha em mensagens de erro.
"""

from typing import Protocol

__all__ = ["GeradorCodigos", "ServicoSenhas"]


class ServicoSenhas(Protocol):
    def gerar_hash(self, senha: str) -> str:
        """Hash Argon2id (formato PHC) da senha em NFC."""
        ...

    def verificar(self, hash_senha: str | None, senha: str) -> bool:
        """True so se a senha confere. Hash ausente/invalido devolve False, sem excecao,
        gastando o mesmo tempo de uma verificacao real (hash ficticio)."""
        ...

    def verificar_ficticio(self, senha: str) -> bool:
        """Verificacao contra o hash ficticio fixo (login inexistente). Sempre False."""
        ...

    def precisa_rehash(self, hash_senha: str) -> bool:
        """True se o hash usa parametros diferentes dos atuais (regravar no login)."""
        ...


class GeradorCodigos(Protocol):
    def novo_codigo(self) -> str:
        """Codigo normalizado de 12 caracteres base32 Crockford (~60 bits, `secrets`)."""
        ...

    def novo_token(self) -> str:
        """Token de sessao opaco (`secrets`, >= 256 bits), seguro para cookie."""
        ...

    def hash_token(self, token: str) -> str:
        """sha256 hex do token: e o unico valor que vai para o banco."""
        ...
