"""DTOs de acesso e pessoas (Fase 3a). Nunca carregam senha, hash, token nem codigo.

Os limites de tamanho aqui so barram corpos absurdos: as regras de login, nome e senha
(com os codigos `login_invalido`, `senha_curta` etc.) sao do dominio (`dominio.acesso`).
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from assistente.aplicacao.acesso import UsuarioAtual

__all__ = [
    "AtualizarEuEntrada",
    "EstadoAcessoDto",
    "LoginEntrada",
    "PrimeiroAdminEntrada",
    "TrocarSenhaEntrada",
    "UsuarioAtualDto",
]

# Folgados de proposito: 129 code points ainda precisam chegar ao dominio (`senha_longa`).
LoginTexto = Annotated[str, Field(max_length=256)]
NomeTexto = Annotated[str, Field(max_length=256)]
SenhaTexto = Annotated[str, Field(max_length=1024)]


class _Entrada(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EstadoAcessoDto(BaseModel):
    configurado: bool = Field(description="False enquanto o primeiro admin nao foi criado")


class PrimeiroAdminEntrada(_Entrada):
    login: LoginTexto
    nome: NomeTexto
    senha: SenhaTexto


class LoginEntrada(_Entrada):
    login: LoginTexto
    senha: SenhaTexto


class AtualizarEuEntrada(_Entrada):
    nome: NomeTexto


class TrocarSenhaEntrada(_Entrada):
    senha_atual: SenhaTexto
    nova_senha: SenhaTexto


class UsuarioAtualDto(BaseModel):
    id: int
    login: str
    nome: str | None
    papel: Literal["admin", "membro"]

    @classmethod
    def de(cls, usuario: UsuarioAtual) -> "UsuarioAtualDto":
        return cls(id=usuario.id, login=usuario.login, nome=usuario.nome, papel=usuario.papel)
