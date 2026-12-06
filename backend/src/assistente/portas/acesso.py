"""Portas de acesso (Fase 3a): persistencia de usuarios, sessoes e codigos de acesso.

So persistencia: as regras de negocio (validar login/senha, expiracao de sessao, quem pode
convidar, limites) ficam em `dominio.acesso` e `aplicacao.acesso`. Tokens de sessao e
codigos chegam aqui ja como HASH (sha256 hex): o texto original nunca e gravado.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

from assistente.portas.repositorio import Conflito

__all__ = [
    "ESTADOS_USUARIO",
    "PAPEIS",
    "TIPOS_CODIGO",
    "USUARIO_INICIAL",
    "CodigoAcesso",
    "EstadoUsuario",
    "LoginEmUso",
    "PapelUsuario",
    "RepositorioCodigos",
    "RepositorioSessoes",
    "RepositorioUsuarios",
    "SessaoRegistro",
    "TipoCodigo",
    "UltimoAdmin",
    "Usuario",
]

# Dono provisorio criado pela migracao 0007 (admin `pendente`): herda o que ja existia.
USUARIO_INICIAL = 1

PapelUsuario = Literal["admin", "membro"]
EstadoUsuario = Literal["pendente", "ativo", "desativado"]
TipoCodigo = Literal["convite", "redefinicao"]
PAPEIS: tuple[PapelUsuario, ...] = ("admin", "membro")
ESTADOS_USUARIO: tuple[EstadoUsuario, ...] = ("pendente", "ativo", "desativado")
TIPOS_CODIGO: tuple[TipoCodigo, ...] = ("convite", "redefinicao")


class LoginEmUso(Conflito):
    """Ja existe usuario com esse login (sem diferenciar maiusculas)."""


class UltimoAdmin(Conflito):
    """A operacao deixaria a casa sem nenhum admin `pendente`/`ativo` (gatilho da 0007)."""


@dataclass(frozen=True, slots=True)
class Usuario:
    id: int
    login: str
    nome: str | None
    papel: PapelUsuario
    estado: EstadoUsuario
    senha_hash: str | None
    criado_em: datetime
    atualizado_em: datetime


@dataclass(frozen=True, slots=True)
class SessaoRegistro:
    token_hash: str
    usuario_id: int
    criada_em: datetime
    ultimo_uso_em: datetime


@dataclass(frozen=True, slots=True)
class CodigoAcesso:
    id: int
    tipo: TipoCodigo
    codigo_hash: str
    usuario_alvo_id: int | None
    criado_por: int
    expira_em: datetime
    usado_em: datetime | None
    revogado_em: datetime | None
    criado_em: datetime


class RepositorioUsuarios(Protocol):
    def obter(self, usuario_id: int) -> Usuario | None: ...

    def obter_por_login(self, login: str) -> Usuario | None:
        """Busca sem diferenciar maiusculas (`COLLATE NOCASE`)."""
        ...

    def listar(self) -> list[Usuario]:
        """Todos os usuarios, em ordem de id."""
        ...

    def contar(self, estados: Sequence[EstadoUsuario] | None = None) -> int: ...

    def criar(self, login: str, nome: str | None, papel: PapelUsuario, senha_hash: str) -> Usuario:
        """Cria um usuario `ativo`. Login repetido -> `LoginEmUso`."""
        ...

    def ativar_pendente(
        self, usuario_id: int, login: str, nome: str | None, senha_hash: str
    ) -> Usuario | None:
        """`pendente` -> `ativo` com login, nome e senha (primeiro acesso), de forma
        condicional e atomica: devolve None se o usuario nao estava mais `pendente`."""
        ...

    def atualizar(
        self,
        usuario_id: int,
        *,
        nome: str | None = None,
        papel: PapelUsuario | None = None,
        estado: EstadoUsuario | None = None,
    ) -> Usuario:
        """Inexistente -> `NaoEncontrado`; deixar a casa sem admin -> `UltimoAdmin`."""
        ...

    def definir_senha(self, usuario_id: int, senha_hash: str) -> Usuario:
        """Troca o hash (usuario `pendente` vira `ativo`). Inexistente -> `NaoEncontrado`."""
        ...


class RepositorioSessoes(Protocol):
    def criar(self, token_hash: str, usuario_id: int) -> SessaoRegistro: ...

    def obter(self, token_hash: str) -> SessaoRegistro | None: ...

    def tocar(self, token_hash: str) -> bool:
        """Atualiza `ultimo_uso_em` para agora; False se a sessao nao existe."""
        ...

    def remover(self, token_hash: str) -> bool: ...

    def remover_do_usuario(self, usuario_id: int, exceto: str | None = None) -> int:
        """Encerra as sessoes do usuario (menos a de hash `exceto`, se dado); devolve quantas."""
        ...

    def remover_sem_uso_desde(self, limite: datetime) -> int:
        """Apaga sessoes com `ultimo_uso_em` anterior a `limite` (expiradas)."""
        ...

    def ultimo_uso_por_usuario(self) -> dict[int, datetime]:
        """`max(ultimo_uso_em)` das sessoes de cada usuario (so quem tem sessao)."""
        ...


class RepositorioCodigos(Protocol):
    def criar(
        self,
        tipo: TipoCodigo,
        codigo_hash: str,
        criado_por: int,
        expira_em: datetime,
        usuario_alvo_id: int | None = None,
    ) -> CodigoAcesso:
        """`redefinicao` exige alvo; `convite` nao aceita alvo (senao `ViolacaoIntegridade`)."""
        ...

    def obter(self, codigo_id: int) -> CodigoAcesso | None: ...

    def obter_valido(self, tipo: TipoCodigo, codigo_hash: str) -> CodigoAcesso | None:
        """Codigo do tipo, nao usado, nao revogado e ainda no prazo (relogio da sessao)."""
        ...

    def consumir(self, tipo: TipoCodigo, codigo_hash: str) -> CodigoAcesso | None:
        """Marca como usado de forma atomica (`UPDATE ... WHERE usado_em IS NULL AND
        revogado_em IS NULL AND expira_em > agora`): so uma chamada concorrente vence;
        as outras (e codigo invalido/expirado/revogado) recebem None."""
        ...

    def revogar(self, codigo_id: int) -> bool:
        """Revoga um codigo ainda nao usado nem revogado; False se nada mudou."""
        ...

    def revogar_pendentes_do_alvo(self, usuario_alvo_id: int) -> int:
        """Revoga as redefinicoes ainda utilizaveis do usuario (ao gerar uma nova)."""
        ...

    def listar(self, tipo: TipoCodigo | None = None) -> list[CodigoAcesso]:
        """Codigos em ordem de id (mais antigos primeiro); `tipo` filtra."""
        ...
