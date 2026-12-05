"""Regras de acesso (Fase 3a, RF-04/RF-07): login, nome, senha, papeis e codigos.

Dominio puro (so stdlib). As mesmas regras sao espelhadas no frontend
(`frontend/src/nucleo/acesso.ts`) e conferidas pela tabela
`tests/fixtures/acesso/casos_validacao.json`.

Nenhuma mensagem de erro contem o valor recebido: `ErroValidacaoAcesso` carrega so
um codigo fixo (ex.: `senha_curta`), seguro para logs e respostas RFC 7807.
"""

import hashlib
import re
import unicodedata
from enum import StrEnum

__all__ = [
    "ALFABETO_CODIGO",
    "CODIGOS_ERRO_ACESSO",
    "ErroValidacaoAcesso",
    "EstadoUsuario",
    "NOME_MAX",
    "NOME_MIN",
    "Papel",
    "SENHA_MAX",
    "SENHA_MIN",
    "TAMANHO_CODIGO",
    "formatar_codigo",
    "hash_codigo",
    "normalizar_codigo",
    "normalizar_login",
    "normalizar_senha",
    "validar_login",
    "validar_nome",
    "validar_senha",
]

SENHA_MIN = 10
SENHA_MAX = 128
NOME_MIN = 1
NOME_MAX = 60
TAMANHO_CODIGO = 12

# Base32 Crockford: sem I, L, O e U (evita confusao na leitura em voz alta/tela).
ALFABETO_CODIGO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
# Decodificacao Crockford tolerante: I/L viram 1 e O vira 0.
_TROCAS_CODIGO = str.maketrans({"I": "1", "L": "1", "O": "0"})
_SEPARADORES_CODIGO = re.compile(r"[\s-]+")

_LOGIN = re.compile(r"[a-z0-9._-]{3,32}", re.ASCII)

CODIGOS_ERRO_ACESSO = frozenset(
    {
        "login_invalido",
        "nome_invalido",
        "senha_curta",
        "senha_longa",
        "senha_igual_login",
        "codigo_invalido",
    }
)


class Papel(StrEnum):
    ADMIN = "admin"
    MEMBRO = "membro"


class EstadoUsuario(StrEnum):
    PENDENTE = "pendente"
    ATIVO = "ativo"
    DESATIVADO = "desativado"


class ErroValidacaoAcesso(ValueError):
    """Entrada de acesso invalida. So o `codigo` e exposto; nunca o valor recebido."""

    def __init__(self, codigo: str) -> None:
        if codigo not in CODIGOS_ERRO_ACESSO:
            raise ValueError("codigo de erro de acesso desconhecido")
        super().__init__(codigo)
        self.codigo = codigo


def normalizar_login(texto: str) -> str:
    """Tira espacos das pontas e passa para minusculas (sem validar)."""
    return texto.strip().lower()


def validar_login(texto: object) -> str:
    """Devolve o login normalizado ou levanta `login_invalido`.

    Regra: `^[a-z0-9._-]{3,32}$` depois de minusculas (so ASCII).
    """
    if not isinstance(texto, str):
        raise ErroValidacaoAcesso("login_invalido")
    login = normalizar_login(texto)
    if _LOGIN.fullmatch(login) is None:
        raise ErroValidacaoAcesso("login_invalido")
    return login


def validar_nome(texto: object) -> str:
    """Devolve o nome em NFC sem espacos nas pontas (1 a 60 code points, sem controle)."""
    if not isinstance(texto, str):
        raise ErroValidacaoAcesso("nome_invalido")
    nome = unicodedata.normalize("NFC", texto).strip()
    if not NOME_MIN <= len(nome) <= NOME_MAX:
        raise ErroValidacaoAcesso("nome_invalido")
    if any(unicodedata.category(c) in ("Cc", "Cf") for c in nome):
        raise ErroValidacaoAcesso("nome_invalido")
    return nome


def normalizar_senha(senha: str) -> str:
    """Unicode NFC. Nada mais e alterado (espacos contam)."""
    return unicodedata.normalize("NFC", senha)


def validar_senha(senha: object, login: str) -> str:
    """Devolve a senha em NFC ou levanta `senha_curta`/`senha_longa`/`senha_igual_login`.

    O tamanho conta code points depois da NFC. A comparacao com o login ignora
    maiusculas. Nao ha exigencia de composicao.
    """
    if not isinstance(senha, str):
        raise ErroValidacaoAcesso("senha_curta")
    normalizada = normalizar_senha(senha)
    if len(normalizada) < SENHA_MIN:
        raise ErroValidacaoAcesso("senha_curta")
    if len(normalizada) > SENHA_MAX:
        raise ErroValidacaoAcesso("senha_longa")
    if normalizada.casefold() == normalizar_login(login).casefold():
        raise ErroValidacaoAcesso("senha_igual_login")
    return normalizada


def normalizar_codigo(texto: object) -> str:
    """Normaliza um codigo de convite/redefinicao para 12 caracteres Crockford maiusculos.

    Aceita hifens/espacos e minusculas; I/L viram 1 e O vira 0. Qualquer outra coisa
    levanta `codigo_invalido` (sem revelar o motivo).
    """
    if not isinstance(texto, str) or len(texto) > 64:
        raise ErroValidacaoAcesso("codigo_invalido")
    codigo = _SEPARADORES_CODIGO.sub("", texto).upper().translate(_TROCAS_CODIGO)
    if len(codigo) != TAMANHO_CODIGO or any(c not in ALFABETO_CODIGO for c in codigo):
        raise ErroValidacaoAcesso("codigo_invalido")
    return codigo


def formatar_codigo(codigo: str) -> str:
    """Exibe o codigo como `XXXX-XXXX-XXXX`."""
    n = normalizar_codigo(codigo)
    return f"{n[0:4]}-{n[4:8]}-{n[8:12]}"


def hash_codigo(codigo: str) -> str:
    """sha256 hex do codigo normalizado: e o unico valor que vai para o banco."""
    return hashlib.sha256(normalizar_codigo(codigo).encode("ascii")).hexdigest()
