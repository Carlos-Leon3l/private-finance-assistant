"""Casos de uso de acesso (Fase 3a): primeiro admin, login, sessao e a propria conta.

RF-03, RF-05 e RNF-01. Recebe as portas (`UnidadeAcesso`, `ServicoSenhas`,
`GeradorCodigos`) e o instante atual (`agora`) injetados: nada aqui conhece HTTP, cookie
nem o limitador de tentativas (que fica na borda da API, antes de qualquer Argon2).

- Tokens de sessao saem de `GeradorCodigos.novo_token` (`secrets`); o banco guarda so o
  `sha256` (`hash_token`). O token em texto so existe na resposta ao navegador.
- A sessao expira com mais de `EXPIRACAO_SESSAO` sem uso; nao ha limite total.
  `ultimo_uso_em` e regravado no maximo a cada `INTERVALO_TOQUE` (o cookie e reemitido
  junto, com `Max-Age` renovado).
- Login com falha sempre gasta um Argon2 (hash ficticio quando o login nao existe ou nao
  esta ativo) e devolve a mesma `CredenciaisInvalidas`.
- Nenhuma excecao carrega login, senha, token ou hash.
"""

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Protocol

from assistente.dominio.acesso import (
    ErroValidacaoAcesso,
    validar_login,
    validar_nome,
    validar_senha,
)
from assistente.portas.acesso import (
    USUARIO_INICIAL,
    PapelUsuario,
    RepositorioCodigos,
    RepositorioSessoes,
    RepositorioUsuarios,
    Usuario,
)
from assistente.portas.senhas import GeradorCodigos, ServicoSenhas

__all__ = [
    "EXPIRACAO_SESSAO",
    "INTERVALO_LIMPEZA",
    "INTERVALO_TOQUE",
    "Autenticacao",
    "CredenciaisInvalidas",
    "ErroAcesso",
    "JaConfigurado",
    "NaoAutenticado",
    "SenhaAtualIncorreta",
    "SessaoAberta",
    "SessaoExpirada",
    "UnidadeAcesso",
    "UsuarioAtual",
    "atualizar_nome",
    "autenticar",
    "configurar_primeiro_admin",
    "entrar",
    "esta_configurado",
    "limpar_sessoes_expiradas",
    "sair",
    "sair_de_todos",
    "trocar_senha",
]

EXPIRACAO_SESSAO = timedelta(days=20)
INTERVALO_TOQUE = timedelta(hours=24)
INTERVALO_LIMPEZA = timedelta(hours=24)


class UnidadeAcesso(Protocol):
    """Os tres repositorios de acesso sobre a mesma conexao/transacao."""

    usuarios: RepositorioUsuarios
    sessoes: RepositorioSessoes
    codigos: RepositorioCodigos

    def transacao(self) -> AbstractContextManager[None]: ...


# ------------------------------------------------------------------------- erros


class ErroAcesso(Exception):
    """Falha de acesso com `codigo` fixo (seguro para log e RFC 7807)."""

    codigo = "erro_acesso"

    def __init__(self, mensagem: str | None = None) -> None:
        super().__init__(mensagem or self.codigo)


class NaoAutenticado(ErroAcesso):
    codigo = "nao_autenticado"


class SessaoExpirada(ErroAcesso):
    codigo = "sessao_expirada"


class CredenciaisInvalidas(ErroAcesso):
    codigo = "credenciais_invalidas"


class JaConfigurado(ErroAcesso):
    codigo = "ja_configurado"


class SenhaAtualIncorreta(ErroAcesso):
    codigo = "senha_atual_incorreta"


# ------------------------------------------------------------------------ modelos


@dataclass(frozen=True, slots=True)
class UsuarioAtual:
    id: int
    login: str
    nome: str | None
    papel: PapelUsuario

    @classmethod
    def de(cls, usuario: Usuario) -> "UsuarioAtual":
        return cls(id=usuario.id, login=usuario.login, nome=usuario.nome, papel=usuario.papel)

    @property
    def admin(self) -> bool:
        return self.papel == "admin"


@dataclass(frozen=True, slots=True)
class SessaoAberta:
    """Sessao recem-criada. `token` e o valor do cookie (nunca gravado nem registrado)."""

    usuario: UsuarioAtual
    token: str

    def __repr__(self) -> str:  # o token nao aparece em repr/log
        return f"SessaoAberta(usuario_id={self.usuario.id})"


@dataclass(frozen=True, slots=True)
class Autenticacao:
    usuario: UsuarioAtual
    renovada: bool  # True: `ultimo_uso_em` foi regravado (reemitir o cookie)


# ---------------------------------------------------------------------- operacoes


def esta_configurado(acesso: UnidadeAcesso) -> bool:
    """False enquanto o dono inicial (usuario 1 da 0007) estiver `pendente`."""
    inicial = acesso.usuarios.obter(USUARIO_INICIAL)
    return inicial is None or inicial.estado != "pendente"


def _abrir_sessao(acesso: UnidadeAcesso, codigos: GeradorCodigos, usuario: Usuario) -> SessaoAberta:
    token = codigos.novo_token()
    acesso.sessoes.criar(codigos.hash_token(token), usuario.id)
    return SessaoAberta(usuario=UsuarioAtual.de(usuario), token=token)


def configurar_primeiro_admin(
    acesso: UnidadeAcesso,
    senhas: ServicoSenhas,
    codigos: GeradorCodigos,
    *,
    login: str,
    nome: str,
    senha: str,
) -> SessaoAberta:
    """Grava login, nome e senha no usuario 1 `pendente`, ativa e abre a sessao.

    A troca e condicional (`UPDATE ... WHERE estado = 'pendente'`): com duas chamadas
    simultaneas so uma vence; a outra recebe `JaConfigurado`. Quem chama garante que a
    requisicao veio do proprio PC (loopback)."""
    if esta_configurado(acesso):
        raise JaConfigurado("instalacao ja configurada")
    login_ok = validar_login(login)
    nome_ok = validar_nome(nome)
    senha_ok = validar_senha(senha, login_ok)
    hash_senha = senhas.gerar_hash(senha_ok)  # lento: fora da transacao
    with acesso.transacao():
        usuario = acesso.usuarios.ativar_pendente(USUARIO_INICIAL, login_ok, nome_ok, hash_senha)
        if usuario is None:
            raise JaConfigurado("instalacao ja configurada")
        return _abrir_sessao(acesso, codigos, usuario)


def entrar(
    acesso: UnidadeAcesso,
    senhas: ServicoSenhas,
    codigos: GeradorCodigos,
    *,
    login: str,
    senha: str,
    agora: datetime,
) -> SessaoAberta:
    """Login. Qualquer falha (login invalido/inexistente, usuario pendente ou desativado,
    senha errada) gasta um Argon2 e levanta a mesma `CredenciaisInvalidas`."""
    try:
        login_ok = validar_login(login)
    except ErroValidacaoAcesso:
        senhas.verificar_ficticio(senha)
        raise CredenciaisInvalidas from None
    usuario = acesso.usuarios.obter_por_login(login_ok)
    if usuario is None or usuario.estado != "ativo":
        senhas.verificar_ficticio(senha)
        raise CredenciaisInvalidas
    if not senhas.verificar(usuario.senha_hash, senha):
        raise CredenciaisInvalidas
    if usuario.senha_hash is not None and senhas.precisa_rehash(usuario.senha_hash):
        usuario = acesso.usuarios.definir_senha(usuario.id, senhas.gerar_hash(senha))
    limpar_sessoes_expiradas(acesso, agora)
    with acesso.transacao():
        return _abrir_sessao(acesso, codigos, usuario)


def autenticar(acesso: UnidadeAcesso, token_hash: str, agora: datetime) -> Autenticacao:
    """Valida a sessao do cookie (ja em hash). Expirada: apaga e levanta `SessaoExpirada`.
    Inexistente ou de usuario que nao esta `ativo`: `NaoAutenticado`."""
    sessao = acesso.sessoes.obter(token_hash)
    if sessao is None:
        raise NaoAutenticado
    if agora - sessao.ultimo_uso_em > EXPIRACAO_SESSAO:
        acesso.sessoes.remover(token_hash)
        raise SessaoExpirada
    usuario = acesso.usuarios.obter(sessao.usuario_id)
    if usuario is None or usuario.estado != "ativo":
        acesso.sessoes.remover(token_hash)
        raise NaoAutenticado
    renovada = False
    if agora - sessao.ultimo_uso_em >= INTERVALO_TOQUE:
        renovada = acesso.sessoes.tocar(token_hash)
    return Autenticacao(usuario=UsuarioAtual.de(usuario), renovada=renovada)


def limpar_sessoes_expiradas(acesso: UnidadeAcesso, agora: datetime) -> int:
    """Limpeza preguicosa: apaga as sessoes sem uso ha mais de `EXPIRACAO_SESSAO`."""
    return acesso.sessoes.remover_sem_uso_desde(agora - EXPIRACAO_SESSAO)


def sair(acesso: UnidadeAcesso, token_hash: str) -> None:
    acesso.sessoes.remover(token_hash)


def sair_de_todos(acesso: UnidadeAcesso, usuario_id: int) -> int:
    """Encerra todas as sessoes do usuario, inclusive a atual."""
    return acesso.sessoes.remover_do_usuario(usuario_id)


def atualizar_nome(acesso: UnidadeAcesso, usuario_id: int, nome: str) -> UsuarioAtual:
    return UsuarioAtual.de(acesso.usuarios.atualizar(usuario_id, nome=validar_nome(nome)))


def trocar_senha(
    acesso: UnidadeAcesso,
    senhas: ServicoSenhas,
    *,
    usuario_id: int,
    senha_atual: str,
    nova_senha: str,
    token_hash_atual: str,
    ao_falhar: Callable[[str], None] | None = None,
) -> None:
    """Troca a propria senha. Senha atual errada -> `SenhaAtualIncorreta` (e `ao_falhar`
    recebe o login, para contar no limite de tentativas). A troca encerra as OUTRAS
    sessoes do usuario; a atual continua."""
    usuario = acesso.usuarios.obter(usuario_id)
    if usuario is None or usuario.estado != "ativo":
        raise NaoAutenticado
    if not senhas.verificar(usuario.senha_hash, senha_atual):
        if ao_falhar is not None:
            ao_falhar(usuario.login)
        raise SenhaAtualIncorreta("senha atual incorreta")
    nova = validar_senha(nova_senha, usuario.login)
    hash_senha = senhas.gerar_hash(nova)
    with acesso.transacao():
        acesso.usuarios.definir_senha(usuario.id, hash_senha)
        acesso.sessoes.remover_do_usuario(usuario.id, exceto=token_hash_atual)
