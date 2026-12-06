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

Convites, pessoas e redefinicao (RF-07, RF-08):
- Codigos de uso unico saem de `GeradorCodigos.novo_codigo` (`secrets`, ~60 bits); o banco
  guarda so o `sha256` do codigo normalizado (`dominio.acesso.hash_codigo`). O codigo em
  texto so existe na resposta ao admin (uma vez) ou no terminal do comando local.
- Convite vale `VALIDADE_CONVITE`; redefinicao, `VALIDADE_REDEFINICAO` (a nova revoga as
  anteriores do mesmo usuario).
- O uso e atomico (`consumir`: `UPDATE ... WHERE usado_em IS NULL AND revogado_em IS NULL
  AND expira_em > agora`): com dois usos simultaneos so um vence. Codigo inexistente,
  expirado, usado ou revogado da sempre a mesma `CodigoInvalido`.
- Sempre ha pelo menos um admin ativo: a aplicacao confere antes e o gatilho da 0007
  garante no banco (`UltimoAdmin`).
"""

from collections.abc import Callable
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal, Protocol

from assistente.dominio.acesso import (
    ErroValidacaoAcesso,
    formatar_codigo,
    hash_codigo,
    validar_login,
    validar_nome,
    validar_senha,
)
from assistente.portas.acesso import (
    USUARIO_INICIAL,
    EstadoUsuario,
    LoginEmUso,
    PapelUsuario,
    RepositorioCodigos,
    RepositorioSessoes,
    RepositorioUsuarios,
    TipoCodigo,
    UltimoAdmin,
    Usuario,
)
from assistente.portas.repositorio import NaoEncontrado, ViolacaoIntegridade
from assistente.portas.senhas import GeradorCodigos, ServicoSenhas

__all__ = [
    "EXPIRACAO_SESSAO",
    "INTERVALO_LIMPEZA",
    "INTERVALO_TOQUE",
    "VALIDADE_CONVITE",
    "VALIDADE_REDEFINICAO",
    "AdminNaoEncontrado",
    "Autenticacao",
    "CodigoGerado",
    "CodigoInvalido",
    "ConvitePendente",
    "CredenciaisInvalidas",
    "ErroAcesso",
    "JaConfigurado",
    "NaoAutenticado",
    "Pessoa",
    "SenhaAtualIncorreta",
    "SessaoAberta",
    "SessaoExpirada",
    "UnidadeAcesso",
    "UsuarioAtual",
    "aceitar_convite",
    "admins_ativos",
    "alterar_pessoa",
    "atualizar_nome",
    "autenticar",
    "configurar_primeiro_admin",
    "convidar",
    "entrar",
    "esta_configurado",
    "gerar_redefinicao",
    "limpar_sessoes_expiradas",
    "listar_convites",
    "listar_pessoas",
    "redefinir_admin_local",
    "revogar_convite",
    "sair",
    "sair_de_todos",
    "trocar_senha",
    "usar_redefinicao",
]

EXPIRACAO_SESSAO = timedelta(days=20)
INTERVALO_TOQUE = timedelta(hours=24)
INTERVALO_LIMPEZA = timedelta(hours=24)
VALIDADE_CONVITE = timedelta(hours=24)
VALIDADE_REDEFINICAO = timedelta(minutes=30)
# Colisao de sha256 de 60 bits aleatorios e improvavel; ainda assim, tenta de novo.
_TENTATIVAS_CODIGO_UNICO = 3


class UnidadeAcesso(Protocol):
    """Os tres repositorios de acesso sobre a mesma conexao/transacao."""

    usuarios: RepositorioUsuarios
    sessoes: RepositorioSessoes
    codigos: RepositorioCodigos

    def transacao(self) -> AbstractContextManager[None]: ...

    def semear_categorias(self, usuario_id: int) -> int:
        """Semeia as categorias padrao do usuario na mesma conexao/transacao."""
        ...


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


class CodigoInvalido(ErroAcesso):
    """Codigo de convite/redefinicao inexistente, expirado, usado ou revogado (sem dizer
    qual dos casos)."""

    codigo = "codigo_invalido"


class AdminNaoEncontrado(ErroAcesso):
    """Comando local: nenhum admin ativo com o login pedido (ou mais de um, sem login)."""

    codigo = "admin_nao_encontrado"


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
class CodigoGerado:
    """Codigo recem-gerado. `codigo` (formatado `XXXX-XXXX-XXXX`) so existe aqui, uma vez."""

    id: int
    codigo: str
    expira_em: datetime

    def __repr__(self) -> str:  # o codigo nao aparece em repr/log
        return f"CodigoGerado(id={self.id})"


@dataclass(frozen=True, slots=True)
class ConvitePendente:
    id: int
    criado_em: datetime
    expira_em: datetime


@dataclass(frozen=True, slots=True)
class Pessoa:
    id: int
    login: str
    nome: str | None
    papel: PapelUsuario
    estado: EstadoUsuario
    criado_em: datetime
    ultimo_acesso_dia: date | None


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


# ------------------------------------------------------------ codigos de uso unico


def _hash_codigo_recebido(codigo: str) -> str:
    try:
        return hash_codigo(codigo)
    except ErroValidacaoAcesso:
        raise CodigoInvalido from None


def _novo_codigo(
    acesso: UnidadeAcesso,
    gerador: GeradorCodigos,
    tipo: TipoCodigo,
    *,
    criado_por: int,
    expira_em: datetime,
    usuario_alvo_id: int | None = None,
) -> CodigoGerado:
    for tentativa in range(_TENTATIVAS_CODIGO_UNICO):
        codigo = gerador.novo_codigo()
        try:
            with acesso.transacao():
                registro = acesso.codigos.criar(
                    tipo, hash_codigo(codigo), criado_por, expira_em, usuario_alvo_id
                )
        except ViolacaoIntegridade:
            if tentativa + 1 == _TENTATIVAS_CODIGO_UNICO:
                raise
            continue
        return CodigoGerado(id=registro.id, codigo=formatar_codigo(codigo), expira_em=expira_em)
    raise AssertionError("inalcancavel")  # pragma: no cover


# ----------------------------------------------------------------------- convites


def convidar(
    acesso: UnidadeAcesso, gerador: GeradorCodigos, *, admin_id: int, agora: datetime
) -> CodigoGerado:
    """Gera um convite de uso unico valido por `VALIDADE_CONVITE`. Quem chama garante que
    `admin_id` e um admin ativo (`AdminDep`)."""
    return _novo_codigo(
        acesso, gerador, "convite", criado_por=admin_id, expira_em=agora + VALIDADE_CONVITE
    )


def listar_convites(acesso: UnidadeAcesso, agora: datetime) -> list[ConvitePendente]:
    """Convites ainda utilizaveis (nao usados, nao revogados e no prazo), sem o codigo."""
    return [
        ConvitePendente(id=c.id, criado_em=c.criado_em, expira_em=c.expira_em)
        for c in acesso.codigos.listar("convite")
        if c.usado_em is None and c.revogado_em is None and c.expira_em > agora
    ]


def revogar_convite(acesso: UnidadeAcesso, convite_id: int) -> None:
    """Revoga um convite pendente. Inexistente, ja usado ou ja revogado -> `NaoEncontrado`."""
    registro = acesso.codigos.obter(convite_id)
    if registro is None or registro.tipo != "convite" or not acesso.codigos.revogar(convite_id):
        raise NaoEncontrado("convite inexistente ou ja encerrado")


def aceitar_convite(
    acesso: UnidadeAcesso,
    senhas: ServicoSenhas,
    gerador: GeradorCodigos,
    *,
    codigo: str,
    login: str,
    nome: str,
    senha: str,
) -> SessaoAberta:
    """Aceite do convite numa unica transacao: consome o codigo, cria o `membro` ativo,
    semeia as categorias padrao dele e abre a sessao.

    Codigo ruim -> `CodigoInvalido` (antes de qualquer Argon2). Login repetido ->
    `LoginEmUso`, e o convite continua valido (a transacao inteira volta)."""
    codigo_hash = _hash_codigo_recebido(codigo)
    if acesso.codigos.obter_valido("convite", codigo_hash) is None:
        raise CodigoInvalido
    login_ok = validar_login(login)
    nome_ok = validar_nome(nome)
    senha_ok = validar_senha(senha, login_ok)
    if acesso.usuarios.obter_por_login(login_ok) is not None:
        raise LoginEmUso("login ja usado")
    hash_senha = senhas.gerar_hash(senha_ok)  # lento: fora da transacao
    with acesso.transacao():
        # Consumir PRIMEIRO: dois aceites simultaneos -> so um passa daqui.
        if acesso.codigos.consumir("convite", codigo_hash) is None:
            raise CodigoInvalido
        usuario = acesso.usuarios.criar(login_ok, nome_ok, "membro", hash_senha)
        acesso.semear_categorias(usuario.id)
        return _abrir_sessao(acesso, gerador, usuario)


# ------------------------------------------------------------------------- pessoas


def listar_pessoas(acesso: UnidadeAcesso) -> list[Pessoa]:
    """Todas as pessoas, com o dia (UTC) do ultimo uso de sessao."""
    ultimos = acesso.sessoes.ultimo_uso_por_usuario()
    return [
        Pessoa(
            id=u.id,
            login=u.login,
            nome=u.nome,
            papel=u.papel,
            estado=u.estado,
            criado_em=u.criado_em,
            ultimo_acesso_dia=ultimos[u.id].date() if u.id in ultimos else None,
        )
        for u in acesso.usuarios.listar()
    ]


def admins_ativos(acesso: UnidadeAcesso) -> list[Usuario]:
    return [u for u in acesso.usuarios.listar() if u.papel == "admin" and u.estado == "ativo"]


def alterar_pessoa(
    acesso: UnidadeAcesso,
    usuario_id: int,
    *,
    papel: PapelUsuario | None = None,
    estado: Literal["ativo", "desativado"] | None = None,
) -> Pessoa:
    """Muda papel e/ou estado. Deixar a casa sem admin ativo -> `UltimoAdmin` (nada muda).
    Desativar encerra todas as sessoes da pessoa. Inexistente -> `NaoEncontrado`."""
    with acesso.transacao():
        alvo = acesso.usuarios.obter(usuario_id)
        if alvo is None:
            raise NaoEncontrado("usuario inexistente")
        deixa_de_ser_admin_ativo = (
            alvo.papel == "admin"
            and alvo.estado == "ativo"
            and (papel == "membro" or estado == "desativado")
        )
        if deixa_de_ser_admin_ativo and len(admins_ativos(acesso)) <= 1:
            raise UltimoAdmin("a casa precisa de pelo menos um admin")
        acesso.usuarios.atualizar(usuario_id, papel=papel, estado=estado)
        if estado == "desativado":
            acesso.sessoes.remover_do_usuario(usuario_id)
    return next(p for p in listar_pessoas(acesso) if p.id == usuario_id)


# ---------------------------------------------------------------------- redefinicao


def gerar_redefinicao(
    acesso: UnidadeAcesso,
    gerador: GeradorCodigos,
    *,
    admin_id: int,
    usuario_id: int,
    agora: datetime,
) -> CodigoGerado:
    """Codigo de redefinicao de senha para `usuario_id`, valido por `VALIDADE_REDEFINICAO`.
    Revoga os codigos de redefinicao ainda pendentes desse usuario. Inexistente ou
    `pendente` (sem conta configurada) -> `NaoEncontrado`."""
    with acesso.transacao():
        alvo = acesso.usuarios.obter(usuario_id)
        if alvo is None or alvo.estado == "pendente":
            raise NaoEncontrado("usuario inexistente")
        acesso.codigos.revogar_pendentes_do_alvo(usuario_id)
        return _novo_codigo(
            acesso,
            gerador,
            "redefinicao",
            criado_por=admin_id,
            expira_em=agora + VALIDADE_REDEFINICAO,
            usuario_alvo_id=usuario_id,
        )


def usar_redefinicao(
    acesso: UnidadeAcesso, senhas: ServicoSenhas, *, codigo: str, nova_senha: str
) -> None:
    """Grava a nova senha e encerra TODAS as sessoes do usuario. Codigo ruim ->
    `CodigoInvalido` (antes de qualquer Argon2); senha fora da regra -> erro de validacao
    sem consumir o codigo."""
    codigo_hash = _hash_codigo_recebido(codigo)
    registro = acesso.codigos.obter_valido("redefinicao", codigo_hash)
    alvo = (
        acesso.usuarios.obter(registro.usuario_alvo_id)
        if registro is not None and registro.usuario_alvo_id is not None
        else None
    )
    if alvo is None or alvo.estado == "pendente":
        raise CodigoInvalido
    hash_senha = senhas.gerar_hash(validar_senha(nova_senha, alvo.login))
    with acesso.transacao():
        consumido = acesso.codigos.consumir("redefinicao", codigo_hash)
        if consumido is None or consumido.usuario_alvo_id != alvo.id:
            raise CodigoInvalido
        acesso.usuarios.definir_senha(alvo.id, hash_senha)
        acesso.sessoes.remover_do_usuario(alvo.id)


def redefinir_admin_local(
    acesso: UnidadeAcesso, gerador: GeradorCodigos, *, login: str | None, agora: datetime
) -> tuple[Usuario, CodigoGerado]:
    """Comando local `redefinir-admin`: codigo de redefinicao para um admin ativo.

    Sem `login`, so funciona se houver exatamente um admin ativo. Login inexistente, que
    nao e admin ativo, ou mais de um admin sem `login` -> `AdminNaoEncontrado`."""
    admins = admins_ativos(acesso)
    if login is not None:
        escolhidos = [a for a in admins if a.login.lower() == login.strip().lower()]
    else:
        escolhidos = admins
    if len(escolhidos) != 1:
        raise AdminNaoEncontrado("informe o login de um admin ativo")
    alvo = escolhidos[0]
    gerado = gerar_redefinicao(acesso, gerador, admin_id=alvo.id, usuario_id=alvo.id, agora=agora)
    return alvo, gerado
