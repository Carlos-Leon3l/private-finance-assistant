"""Persistencia de acesso (Fase 3a): usuarios, sessoes e codigos. So dados ficticios."""

import hashlib
from datetime import UTC, datetime, timedelta

import pytest

from assistente.adaptadores.sqlite import AcessoSqlite, abrir_banco
from assistente.portas.acesso import LoginEmUso, UltimoAdmin
from assistente.portas.repositorio import NaoEncontrado, ViolacaoIntegridade

HASH_SENHA = "$argon2id$v=19$m=65536,t=3,p=1$ficticio$ficticio"


def _h(texto: str) -> str:
    return hashlib.sha256(texto.encode()).hexdigest()


class Relogio:
    def __init__(self) -> None:
        self.agora = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.agora


@pytest.fixture
def relogio():
    return Relogio()


@pytest.fixture
def banco(tmp_path, relogio):
    with abrir_banco(
        tmp_path / "a.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1
    ) as b:
        yield b


@pytest.fixture
def acesso(banco):
    return AcessoSqlite(sessao=banco.sessao)


# ------------------------------------------------------------------------ usuarios


def test_usuario_inicial_pendente_e_primeiro_acesso_condicional(acesso):
    inicial = acesso.usuarios.obter(1)
    assert (inicial.login, inicial.papel, inicial.estado, inicial.senha_hash) == (
        "admin",
        "admin",
        "pendente",
        None,
    )
    ativado = acesso.usuarios.ativar_pendente(1, "dona", "Dona Ficticia", HASH_SENHA)
    assert (ativado.login, ativado.nome, ativado.estado) == ("dona", "Dona Ficticia", "ativo")
    assert ativado.senha_hash == HASH_SENHA
    # Segunda tentativa (corrida do primeiro acesso): ninguem mais e `pendente`.
    assert acesso.usuarios.ativar_pendente(1, "outro", None, HASH_SENHA) is None
    assert acesso.usuarios.obter(1).login == "dona"


def test_criar_listar_e_login_sem_diferenciar_maiusculas(acesso):
    bia = acesso.usuarios.criar("bia", "Bia", "membro", HASH_SENHA)
    assert (bia.estado, bia.papel) == ("ativo", "membro")
    assert acesso.usuarios.obter_por_login("BIA").id == bia.id
    assert acesso.usuarios.obter_por_login("ninguem") is None
    with pytest.raises(LoginEmUso):
        acesso.usuarios.criar("bia", None, "membro", HASH_SENHA)
    with pytest.raises(ViolacaoIntegridade):
        acesso.usuarios.criar("Com Espaco", None, "membro", HASH_SENHA)
    with pytest.raises(ValueError):
        acesso.usuarios.criar("caio", None, "dono", HASH_SENHA)
    assert [u.login for u in acesso.usuarios.listar()] == ["admin", "bia"]
    assert acesso.usuarios.contar() == 2
    assert acesso.usuarios.contar(["ativo"]) == 1
    assert acesso.usuarios.contar([]) == 0


def test_atualizar_respeita_o_ultimo_admin(acesso, relogio):
    with pytest.raises(UltimoAdmin):
        acesso.usuarios.atualizar(1, estado="desativado")
    with pytest.raises(UltimoAdmin):
        acesso.usuarios.atualizar(1, papel="membro")
    assert acesso.usuarios.obter(1).papel == "admin"  # nada mudou
    bia = acesso.usuarios.criar("bia", "Bia", "membro", HASH_SENHA)
    relogio.agora += timedelta(minutes=1)
    promovida = acesso.usuarios.atualizar(bia.id, papel="admin", nome="Bia F.")
    assert (promovida.papel, promovida.nome) == ("admin", "Bia F.")
    assert promovida.atualizado_em > bia.atualizado_em
    assert acesso.usuarios.atualizar(1, papel="membro").papel == "membro"
    with pytest.raises(NaoEncontrado):
        acesso.usuarios.atualizar(999, nome="x")
    assert acesso.usuarios.atualizar(bia.id).id == bia.id  # sem campos: so confere


def test_definir_senha_ativa_pendente(acesso):
    usuario = acesso.usuarios.definir_senha(1, HASH_SENHA)
    assert (usuario.estado, usuario.senha_hash) == ("ativo", HASH_SENHA)
    with pytest.raises(NaoEncontrado):
        acesso.usuarios.definir_senha(999, HASH_SENHA)


# ------------------------------------------------------------------------- sessoes


def test_sessoes_por_hash(acesso, relogio):
    acesso.usuarios.definir_senha(1, HASH_SENHA)
    bia = acesso.usuarios.criar("bia", None, "membro", HASH_SENHA)
    s1 = acesso.sessoes.criar(_h("token-1"), 1)
    acesso.sessoes.criar(_h("token-2"), 1)
    acesso.sessoes.criar(_h("token-3"), bia.id)
    assert acesso.sessoes.obter(_h("token-1")) == s1
    assert acesso.sessoes.obter(_h("nao-existe")) is None
    with pytest.raises(NaoEncontrado):
        acesso.sessoes.criar(_h("token-x"), 999)
    with pytest.raises(ViolacaoIntegridade):
        acesso.sessoes.criar("curto-demais", 1)  # so hash sha256 hex

    relogio.agora += timedelta(days=3)
    assert acesso.sessoes.tocar(_h("token-1"))
    assert acesso.sessoes.obter(_h("token-1")).ultimo_uso_em == relogio.agora
    assert not acesso.sessoes.tocar(_h("nao-existe"))

    limite = relogio.agora - timedelta(days=1)  # token-2 e token-3 nao foram usados
    assert acesso.sessoes.remover_sem_uso_desde(limite) == 2
    assert acesso.sessoes.remover(_h("token-1"))
    assert not acesso.sessoes.remover(_h("token-1"))

    acesso.sessoes.criar(_h("a"), bia.id)
    acesso.sessoes.criar(_h("b"), bia.id)
    assert acesso.sessoes.remover_do_usuario(bia.id) == 2


# ------------------------------------------------------------------------- codigos


def test_convite_e_redefinicao_restricoes(acesso, relogio):
    expira = relogio.agora + timedelta(hours=24)
    convite = acesso.codigos.criar("convite", _h("C1"), 1, expira)
    assert (convite.tipo, convite.usuario_alvo_id, convite.usado_em) == ("convite", None, None)
    assert convite.expira_em == expira
    with pytest.raises(ViolacaoIntegridade):
        acesso.codigos.criar("convite", _h("C2"), 1, expira, usuario_alvo_id=1)
    with pytest.raises(ViolacaoIntegridade):
        acesso.codigos.criar("redefinicao", _h("R1"), 1, expira)  # sem alvo
    with pytest.raises(ViolacaoIntegridade):
        acesso.codigos.criar("convite", _h("C1"), 1, expira)  # hash repetido
    with pytest.raises(NaoEncontrado):
        acesso.codigos.criar("convite", _h("C3"), 999, expira)
    with pytest.raises(ValueError):
        acesso.codigos.criar("magico", _h("C4"), 1, expira)
    assert acesso.codigos.obter(convite.id) == convite


def test_consumo_atomico_de_uso_unico(acesso, relogio):
    acesso.codigos.criar("convite", _h("C1"), 1, relogio.agora + timedelta(hours=24))
    assert acesso.codigos.obter_valido("convite", _h("C1")) is not None
    assert acesso.codigos.obter_valido("redefinicao", _h("C1")) is None  # outro tipo
    usado = acesso.codigos.consumir("convite", _h("C1"))
    assert usado is not None and usado.usado_em == relogio.agora
    assert acesso.codigos.consumir("convite", _h("C1")) is None  # so um vence
    assert acesso.codigos.obter_valido("convite", _h("C1")) is None
    assert acesso.codigos.consumir("convite", _h("nao-existe")) is None
    assert not acesso.codigos.revogar(usado.id)  # usado nao se revoga


def test_expirado_e_revogado_nao_valem(acesso, relogio):
    curto = acesso.codigos.criar("convite", _h("C1"), 1, relogio.agora + timedelta(minutes=30))
    revogado = acesso.codigos.criar("convite", _h("C2"), 1, relogio.agora + timedelta(hours=1))
    assert acesso.codigos.revogar(revogado.id)
    assert not acesso.codigos.revogar(revogado.id)
    assert acesso.codigos.consumir("convite", _h("C2")) is None
    relogio.agora += timedelta(minutes=30)  # expira_em > agora: no limite ja expirou
    assert acesso.codigos.consumir("convite", _h("C1")) is None
    assert acesso.codigos.obter(curto.id).usado_em is None
    assert [c.id for c in acesso.codigos.listar("convite")] == [curto.id, revogado.id]
    assert acesso.codigos.listar("redefinicao") == []


def test_revogar_redefinicoes_pendentes_do_alvo(acesso, relogio):
    bia = acesso.usuarios.criar("bia", None, "membro", HASH_SENHA)
    validade = relogio.agora + timedelta(minutes=30)
    antiga = acesso.codigos.criar("redefinicao", _h("R1"), 1, validade, usuario_alvo_id=bia.id)
    usada = acesso.codigos.criar("redefinicao", _h("R2"), 1, validade, usuario_alvo_id=bia.id)
    acesso.codigos.consumir("redefinicao", _h("R2"))
    outra = acesso.codigos.criar("redefinicao", _h("R3"), 1, validade, usuario_alvo_id=1)
    assert acesso.codigos.revogar_pendentes_do_alvo(bia.id) == 1
    assert acesso.codigos.obter(antiga.id).revogado_em == relogio.agora
    assert acesso.codigos.obter(usada.id).revogado_em is None
    assert acesso.codigos.obter(outra.id).revogado_em is None


def test_transacao_compartilhada_com_o_banco(banco, acesso):
    """Criar usuario e semear as categorias dele e atomico (mesma sessao)."""
    with pytest.raises(RuntimeError), banco.transacao():
        bia = acesso.usuarios.criar("bia", None, "membro", HASH_SENHA)
        banco.com_usuario(bia.id).categorias.semear_padrao()
        raise RuntimeError("desfaz")
    assert acesso.usuarios.obter_por_login("bia") is None
    (n,) = banco.conexao.execute("SELECT count(*) FROM categorias WHERE usuario_id <> 1").fetchone()
    assert n == 0
    with acesso.transacao():
        bia = acesso.usuarios.criar("bia", None, "membro", HASH_SENHA)
        assert banco.com_usuario(bia.id).categorias.semear_padrao() == 17


def test_banco_guarda_so_hashes(banco, acesso, relogio):
    acesso.sessoes.criar(_h("TOKEN-MARCADOR"), 1)
    acesso.codigos.criar("convite", _h("CODIGO-MARCADOR"), 1, relogio.agora + timedelta(hours=1))
    banco.conexao.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    dump = "\n".join(banco.conexao.iterdump())
    assert "TOKEN-MARCADOR" not in dump and "CODIGO-MARCADOR" not in dump
    assert _h("TOKEN-MARCADOR") in dump
