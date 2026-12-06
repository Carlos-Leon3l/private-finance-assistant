"""DTOs de acesso e pessoas (Fase 3a). Nunca carregam senha, hash, token nem codigo.

Os limites de tamanho aqui so barram corpos absurdos: as regras de login, nome e senha
(com os codigos `login_invalido`, `senha_curta` etc.) sao do dominio (`dominio.acesso`).
"""

from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from assistente.aplicacao.acesso import ConvitePendente, Pessoa, UsuarioAtual

__all__ = [
    "AceitarConviteEntrada",
    "AlterarPessoaEntrada",
    "AtualizarEuEntrada",
    "CodigoCriadoDto",
    "ConviteDto",
    "EstadoAcessoDto",
    "LoginEntrada",
    "PessoaDto",
    "PrimeiroAdminEntrada",
    "TrocarSenhaEntrada",
    "UsarRedefinicaoEntrada",
    "UsuarioAtualDto",
]

# Folgados de proposito: 129 code points ainda precisam chegar ao dominio (`senha_longa`).
LoginTexto = Annotated[str, Field(max_length=256)]
NomeTexto = Annotated[str, Field(max_length=256)]
SenhaTexto = Annotated[str, Field(max_length=1024)]
# O dominio aceita hifens/espacos e normaliza (`codigo_invalido` para o resto).
CodigoTexto = Annotated[str, Field(max_length=64)]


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


# --------------------------------------------------------------- convites e pessoas


class CodigoCriadoDto(BaseModel):
    """Convite ou redefinicao recem-gerado: o codigo so aparece NESTA resposta."""

    id: int
    codigo: str = Field(description="Codigo de uso unico, formato XXXX-XXXX-XXXX")
    link: str = Field(description="Link com o codigo no fragmento (#), que nao vai ao servidor")
    expira_em: datetime


class ConviteDto(BaseModel):
    """Convite pendente (sem o codigo)."""

    id: int
    criado_em: datetime
    expira_em: datetime

    @classmethod
    def de(cls, convite: ConvitePendente) -> "ConviteDto":
        return cls(id=convite.id, criado_em=convite.criado_em, expira_em=convite.expira_em)


class AceitarConviteEntrada(_Entrada):
    codigo: CodigoTexto
    login: LoginTexto
    nome: NomeTexto
    senha: SenhaTexto


class PessoaDto(BaseModel):
    id: int
    login: str
    nome: str | None
    papel: Literal["admin", "membro"]
    estado: Literal["pendente", "ativo", "desativado"]
    criado_em: datetime
    ultimo_acesso_dia: date | None = Field(description="Dia (UTC) do ultimo uso de sessao")

    @classmethod
    def de(cls, pessoa: Pessoa) -> "PessoaDto":
        return cls(
            id=pessoa.id,
            login=pessoa.login,
            nome=pessoa.nome,
            papel=pessoa.papel,
            estado=pessoa.estado,
            criado_em=pessoa.criado_em,
            ultimo_acesso_dia=pessoa.ultimo_acesso_dia,
        )


class AlterarPessoaEntrada(_Entrada):
    papel: Literal["admin", "membro"] | None = None
    estado: Literal["ativo", "desativado"] | None = None


class UsarRedefinicaoEntrada(_Entrada):
    codigo: CodigoTexto
    nova_senha: SenhaTexto
