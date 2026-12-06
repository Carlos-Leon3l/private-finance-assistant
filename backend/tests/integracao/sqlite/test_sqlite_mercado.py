"""Repositorio de mercado no SQLite (RF-02). Somente dados ficticios e bancos temporarios."""

from datetime import UTC, date, datetime, timedelta

import pytest

from assistente.adaptadores.sqlite import abrir_banco
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.dominio.mercado import LIMITE_ATIVOS, OrigemBriefing, Ponto, SituacaoAtivo
from assistente.portas.mercado import (
    LIMITE_CODIGOS_COLETA,
    LIMITE_PESSOAL,
    AtivoDuplicado,
    EscopoAtivo,
    FonteDuplicada,
    JaNaCasa,
    LimiteAtivos,
    LimiteColeta,
    LimiteListaPessoal,
    MercadoInvalido,
    NovaNoticia,
)
from assistente.portas.repositorio import NaoEncontrado, ViolacaoIntegridade


class RelogioFalso:
    def __init__(self) -> None:
        self.agora = datetime(2026, 6, 1, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.agora


@pytest.fixture
def relogio():
    return RelogioFalso()


@pytest.fixture
def banco(tmp_path, relogio):
    b = abrir_banco(tmp_path / "t.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


@pytest.fixture
def repo(banco):
    return banco.mercado


# ------------------------------------------------------------------ ativos


def test_seed_de_ativos(repo):
    ativos = repo.listar_ativos()
    assert [a.codigo for a in ativos] == ["^BVSP", "USDBRL=X", "^GSPC"]
    assert all(a.ativo and a.situacao is SituacaoAtivo.OK for a in ativos)


def test_adicionar_ativo_normaliza_e_valida(repo):
    novo = repo.adicionar_ativo(" petr4.sa ", "Petrobras", "acao")
    assert novo.codigo == "PETR4.SA" and novo.ordem == 4
    with pytest.raises(AtivoDuplicado):
        repo.adicionar_ativo("PETR4.SA", "Outra", "acao")
    with pytest.raises(MercadoInvalido) as erro:
        repo.adicionar_ativo("PETR4 SA<script>", "x", "acao")
    assert "script" not in str(erro.value)
    with pytest.raises(MercadoInvalido):
        repo.adicionar_ativo("VALE3.SA", "", "acao")
    with pytest.raises(ValueError):
        repo.adicionar_ativo("VALE3.SA", "Vale", "cripto")


def test_limite_de_30_ativos(repo):
    for i in range(LIMITE_ATIVOS - 3):
        repo.adicionar_ativo(f"T{i}", f"Teste {i}", "acao")
    assert len(repo.listar_ativos()) == LIMITE_ATIVOS
    with pytest.raises(LimiteAtivos):
        repo.adicionar_ativo("EXTRA", "Extra", "acao")
    assert len(repo.listar_ativos()) == LIMITE_ATIVOS


def test_editar_ativo_volta_situacao_para_ok(repo):
    bvsp = repo.listar_ativos()[0]
    repo.marcar_situacao_ativo(bvsp.codigo, SituacaoAtivo.NAO_ENCONTRADO)
    assert repo.obter_ativo(bvsp.id).situacao is SituacaoAtivo.NAO_ENCONTRADO
    editado = repo.atualizar_ativo(bvsp.id, nome="Ibov", ativo=False)
    assert editado.nome == "Ibov" and not editado.ativo
    assert editado.situacao is SituacaoAtivo.OK
    assert [a.codigo for a in repo.listar_ativos(somente_ativos=True)] == ["USDBRL=X", "^GSPC"]
    with pytest.raises(AtivoDuplicado):
        repo.atualizar_ativo(bvsp.id, codigo="^gspc")
    with pytest.raises(NaoEncontrado):
        repo.atualizar_ativo(9999, nome="x")
    repo.remover_ativo(bvsp.id)
    with pytest.raises(NaoEncontrado):
        repo.remover_ativo(bvsp.id)


# ------------------------------------------------------------------ fontes


def test_fontes_so_https_e_unicas(repo):
    assert repo.listar_fontes() == []
    fonte = repo.adicionar_fonte("Feed ficticio", "https://exemplo.invalid/rss")
    assert fonte.ativa
    with pytest.raises(FonteDuplicada):
        repo.adicionar_fonte("Outro", "https://exemplo.invalid/rss")
    for ruim in ("http://exemplo.invalid/rss", "ftp://x/y", "https://", "nada"):
        with pytest.raises(MercadoInvalido):
            repo.adicionar_fonte("x", ruim)
    desativada = repo.atualizar_fonte(fonte.id, ativa=False)
    assert not desativada.ativa and repo.listar_fontes(somente_ativas=True) == []
    with pytest.raises(NaoEncontrado):
        repo.obter_fonte(9999)


# ---------------------------------------------------------------- cotacoes


def test_upsert_de_cotacoes_idempotente(repo, banco):
    pontos = [
        Ponto(date(2026, 1, 2), 1_200_000),
        Ponto(date(2026, 1, 5), None),  # lacuna do Yahoo: ignorada, nunca zero
        Ponto(date(2026, 1, 6), 1_210_000),
    ]
    assert repo.gravar_cotacoes("yahoo:^BVSP", pontos) == 2
    assert repo.gravar_cotacoes("yahoo:^BVSP", pontos) == 2
    (total,) = banco.conexao.execute("SELECT count(*) FROM cotacoes").fetchone()
    assert total == 2
    repo.gravar_cotacoes("yahoo:^BVSP", [Ponto(date(2026, 1, 6), 1_215_000)])
    assert repo.serie("yahoo:^BVSP") == [
        Ponto(date(2026, 1, 2), 1_200_000),
        Ponto(date(2026, 1, 6), 1_215_000),
    ]
    assert repo.serie("yahoo:^BVSP", desde=date(2026, 1, 3)) == [Ponto(date(2026, 1, 6), 1_215_000)]
    assert repo.ultima_data("yahoo:^BVSP") == date(2026, 1, 6)
    assert repo.ultima_data("yahoo:^GSPC") is None


def test_cotacao_recusa_float_e_datetime(repo):
    with pytest.raises(TypeError):
        repo.gravar_cotacoes("bcb:432", [Ponto(date(2026, 1, 2), 15.0)])  # type: ignore[arg-type]
    with pytest.raises(TypeError):
        repo.gravar_cotacoes("bcb:432", [Ponto(datetime(2026, 1, 2), 1)])  # type: ignore[arg-type]


# ---------------------------------------------------------------- noticias


def test_noticias_unicas_por_fonte_e_link_normalizado(repo, relogio):
    a = repo.adicionar_fonte("A", "https://a.invalid/rss").id
    b = repo.adicionar_fonte("B", "https://b.invalid/rss").id
    publicada = datetime(2026, 6, 1, 9, 0, tzinfo=UTC)
    itens = [
        NovaNoticia("Manchete ficticia", "https://n.invalid/x?utm_source=a#topo", publicada),
        NovaNoticia("Manchete repetida", "https://N.invalid/x?utm_medium=b", publicada),
        NovaNoticia("Sem data", "https://n.invalid/y", None),
        NovaNoticia("Link ruim", "javascript:alert(1)", publicada),
        NovaNoticia("   ", "https://n.invalid/z", publicada),
    ]
    assert repo.gravar_noticias(a, itens) == 2
    assert repo.gravar_noticias(a, itens) == 0
    assert repo.gravar_noticias(b, itens[:1]) == 1  # mesmo link em outro feed: grava
    noticias = repo.listar_noticias()
    assert [n.titulo for n in noticias] == ["Sem data", "Manchete ficticia"]  # dedup na lista
    sem_data = noticias[0]
    assert sem_data.publicada_em == relogio.agora == sem_data.coletada_em
    assert noticias[1].fonte_nome == "A"
    with pytest.raises(NaoEncontrado):
        repo.gravar_noticias(9999, itens[:1])
    with pytest.raises(MercadoInvalido):
        repo.listar_noticias(limite=101)


def test_remover_fonte_remove_noticias(repo, banco):
    fonte = repo.adicionar_fonte("A", "https://a.invalid/rss").id
    repo.gravar_noticias(fonte, [NovaNoticia("T", "https://n.invalid/1", None)])
    repo.remover_fonte(fonte)
    assert banco.conexao.execute("SELECT count(*) FROM noticias").fetchone()[0] == 0


# ------------------------------------------------------------------ coletas


def test_coletas_registram_sucesso_e_erro_sanitizado(repo, relogio):
    assert repo.ultimo_sucesso() is None
    repo.registrar_coleta("bcb:432")
    inicio = relogio.agora
    relogio.agora += timedelta(hours=1)
    repo.registrar_coleta("bcb:432", "http_503")
    repo.registrar_coleta("yahoo:^BVSP", "Erro com valor 1.234,56")
    coletas = {c.fonte: c for c in repo.listar_coletas()}
    assert coletas["bcb:432"].ultimo_sucesso_em == inicio
    assert coletas["bcb:432"].ultima_tentativa_em == relogio.agora
    assert coletas["bcb:432"].erro == "http_503"
    assert coletas["yahoo:^BVSP"].erro == "codigo_invalido"
    assert coletas["yahoo:^BVSP"].ultimo_sucesso_em is None
    assert repo.ultimo_sucesso() == inicio
    repo.registrar_coleta("bcb:432")
    assert repo.listar_coletas()[0].erro is None


# ---------------------------------------------------------------- briefings


def test_briefing_guarda_fatos(repo, relogio):
    assert repo.ultimo_briefing() is None
    repo.salvar_briefing(OrigemBriefing.DETERMINISTICO, "Primeiro.", {"selic": "15,00%"})
    relogio.agora += timedelta(minutes=1)
    salvo = repo.salvar_briefing("ia", "Segundo.", {"manchetes": ["a", "b"]})
    ultimo = repo.ultimo_briefing()
    assert ultimo == salvo
    assert ultimo.origem is OrigemBriefing.IA and ultimo.fatos == {"manchetes": ["a", "b"]}
    with pytest.raises(MercadoInvalido):
        repo.salvar_briefing("ia", "", {})
    with pytest.raises(MercadoInvalido):
        repo.salvar_briefing("ia", "x", {"d": object()})
    with pytest.raises(ValueError):
        repo.salvar_briefing("nuvem", "x", {})


# ----------------------------------------------------------------- retencao


def test_retencao_noticias_30_dias_e_cotacoes_5_anos(repo, relogio):
    fonte = repo.adicionar_fonte("A", "https://a.invalid/rss").id
    agora = relogio.agora
    repo.gravar_noticias(
        fonte,
        [
            NovaNoticia("Velha", "https://n.invalid/v", agora - timedelta(days=31)),
            NovaNoticia("Limite", "https://n.invalid/l", agora - timedelta(days=29)),
        ],
    )
    repo.gravar_cotacoes(
        "yahoo:^BVSP",
        [
            Ponto(date(2021, 5, 31), 1),  # mais de 5 anos
            Ponto(date(2021, 6, 1), 2),  # exatamente 5 anos: fica
            Ponto(date(2026, 6, 1), 3),
        ],
    )
    assert repo.aplicar_retencao() == (1, 1)
    assert [n.titulo for n in repo.listar_noticias()] == ["Limite"]
    assert [p.valor_e4 for p in repo.serie("yahoo:^BVSP")] == [2, 3]
    assert repo.aplicar_retencao() == (0, 0)


def test_restricao_do_banco_vira_erro_generico(repo):
    with pytest.raises(ViolacaoIntegridade):
        repo.registrar_coleta("x" * 50)


# ------------------------------------------------- Fase 3a: casa e lista pessoal (RF-11)


def _novo_usuario(banco, login: str, estado: str = "ativo") -> int:
    acesso = AcessoSqlite(sessao=banco.sessao)
    usuario = acesso.usuarios.criar(login, None, "membro", "hash-ficticio")
    if estado != "ativo":
        acesso.usuarios.atualizar(usuario.id, estado=estado)
    return usuario.id


@pytest.fixture
def dois(banco):
    """Dois membros ativos: (mercado de A, mercado de B)."""
    a = banco.com_usuario(_novo_usuario(banco, "membro.a")).mercado
    b = banco.com_usuario(_novo_usuario(banco, "membro.b")).mercado
    return a, b


def test_lista_pessoal_so_o_dono_ve_e_edita(repo, dois):
    a, b = dois
    itub = a.adicionar_ativo("itub4.sa", "Itau", "acao", EscopoAtivo.PESSOAL)
    assert itub.escopo is EscopoAtivo.PESSOAL and itub.ordem == 1
    assert [x.codigo for x in a.listar_ativos_do_usuario()] == [
        "^BVSP",
        "USDBRL=X",
        "^GSPC",
        "ITUB4.SA",
    ]
    assert "ITUB4.SA" not in {x.codigo for x in b.listar_ativos_do_usuario()}
    assert "ITUB4.SA" not in {x.codigo for x in a.listar_ativos()}  # a casa (briefing)
    assert "ITUB4.SA" not in {x.codigo for x in repo.listar_ativos_visiveis()}
    # BOLA: B (e o dono inicial) nao le, nao edita e nao remove o ativo pessoal de A
    for outro in (b, repo):
        with pytest.raises(NaoEncontrado):
            outro.obter_ativo(itub.id)
        with pytest.raises(NaoEncontrado):
            outro.atualizar_ativo(itub.id, nome="Invadido")
        with pytest.raises(NaoEncontrado):
            outro.remover_ativo(itub.id)
    assert a.obter_ativo(itub.id) == itub
    a.remover_ativo(itub.id)
    assert [x.escopo for x in a.listar_ativos_do_usuario()] == [EscopoAtivo.CASA] * 3


def test_mesmo_codigo_em_duas_listas_pessoais_e_ja_na_casa(dois):
    a, b = dois
    a.adicionar_ativo("ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL)
    b.adicionar_ativo("ITUB4.SA", "Itau do B", "acao", EscopoAtivo.PESSOAL)
    with pytest.raises(AtivoDuplicado):
        a.adicionar_ativo("itub4.sa", "De novo", "acao", EscopoAtivo.PESSOAL)
    with pytest.raises(JaNaCasa):
        a.adicionar_ativo("^bvsp", "Ibov", "indice", EscopoAtivo.PESSOAL)
    vale = a.adicionar_ativo("VALE3.SA", "Vale", "acao", EscopoAtivo.PESSOAL)
    with pytest.raises(JaNaCasa):
        a.atualizar_ativo(vale.id, codigo="^GSPC")
    assert a.obter_ativo(vale.id).codigo == "VALE3.SA"


def test_codigo_nas_duas_listas_aparece_uma_vez_como_casa(repo, dois):
    a, _ = dois
    a.adicionar_ativo("PETR4.SA", "Petro pessoal", "acao", EscopoAtivo.PESSOAL)
    repo.adicionar_ativo("PETR4.SA", "Petrobras", "acao")  # o admin poe na casa depois
    visiveis = [x for x in a.listar_ativos_visiveis() if x.codigo == "PETR4.SA"]
    assert [(x.escopo, x.nome) for x in visiveis] == [(EscopoAtivo.CASA, "Petrobras")]
    # na gestao (sem deduplicar) a linha pessoal continua la, para o dono poder remover
    escopos = [x.escopo for x in a.listar_ativos_do_usuario() if x.codigo == "PETR4.SA"]
    assert escopos == [EscopoAtivo.CASA, EscopoAtivo.PESSOAL]


def test_limite_de_20_na_lista_pessoal(dois):
    a, b = dois
    for i in range(LIMITE_PESSOAL):
        a.adicionar_ativo(f"P{i}", "X", "acao", EscopoAtivo.PESSOAL)
    with pytest.raises(LimiteListaPessoal):
        a.adicionar_ativo("P99", "X", "acao", EscopoAtivo.PESSOAL)
    assert len(a.listar_ativos_do_usuario()) == 3 + LIMITE_PESSOAL
    b.adicionar_ativo("P99", "X", "acao", EscopoAtivo.PESSOAL)  # o limite e por lista


def test_limite_de_120_codigos_distintos_na_coleta(banco, repo):
    membros = [banco.com_usuario(_novo_usuario(banco, f"membro{n}")).mercado for n in range(6)]
    total = 3  # seed da casa
    for n, m in enumerate(membros):
        for i in range(LIMITE_PESSOAL):
            if total == LIMITE_CODIGOS_COLETA:
                break
            m.adicionar_ativo(f"U{n}X{i}", "X", "acao", EscopoAtivo.PESSOAL)
            total += 1
    assert len(repo.ativos_para_coleta()) == LIMITE_CODIGOS_COLETA
    ultimo = membros[-1]
    with pytest.raises(LimiteColeta):
        ultimo.adicionar_ativo("NOVO3.SA", "X", "acao", EscopoAtivo.PESSOAL)
    with pytest.raises(LimiteColeta):
        repo.adicionar_ativo("NOVO3.SA", "X", "acao")  # vale tambem para a casa
    # um codigo ja coletado nao aumenta o total
    ultimo.adicionar_ativo("U0X0", "Repetido", "acao", EscopoAtivo.PESSOAL)
    # trocar o codigo para um novo tambem esbarra no limite
    proprio = next(x for x in ultimo.listar_ativos_do_usuario() if x.codigo == "U0X0")
    with pytest.raises(LimiteColeta):
        ultimo.atualizar_ativo(proprio.id, codigo="NOVO3.SA")


def test_coleta_unica_deduplica_e_ignora_usuario_desativado(banco, repo, dois):
    a, b = dois
    a.adicionar_ativo("ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL)
    b.adicionar_ativo("ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL)
    desligado = b.adicionar_ativo("WEGE3.SA", "Weg", "acao", EscopoAtivo.PESSOAL)
    b.atualizar_ativo(desligado.id, ativo=False)
    c_id = _novo_usuario(banco, "membro.c")
    banco.com_usuario(c_id).mercado.adicionar_ativo("BBAS3.SA", "BB", "acao", EscopoAtivo.PESSOAL)
    codigos = [x.codigo for x in repo.ativos_para_coleta()]
    assert codigos == ["^BVSP", "USDBRL=X", "^GSPC", "ITUB4.SA", "BBAS3.SA"]
    AcessoSqlite(sessao=banco.sessao).usuarios.atualizar(c_id, estado="desativado")
    assert "BBAS3.SA" not in {x.codigo for x in repo.ativos_para_coleta()}


def test_situacao_vale_para_todas_as_linhas_do_codigo(repo, dois):
    a, b = dois
    ia = a.adicionar_ativo("ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL)
    ib = b.adicionar_ativo("ITUB4.SA", "Itau", "acao", EscopoAtivo.PESSOAL)
    repo.marcar_situacao_ativo("ITUB4.SA", SituacaoAtivo.NAO_ENCONTRADO)
    assert a.obter_ativo(ia.id).situacao is SituacaoAtivo.NAO_ENCONTRADO
    assert b.obter_ativo(ib.id).situacao is SituacaoAtivo.NAO_ENCONTRADO
    coleta = {x.codigo: x.situacao for x in repo.ativos_para_coleta()}
    assert coleta["ITUB4.SA"] is SituacaoAtivo.NAO_ENCONTRADO
    # B edita a propria linha: o codigo volta a ser tentado na coleta unica
    b.atualizar_ativo(ib.id, nome="Itau Unibanco")
    coleta = {x.codigo: x.situacao for x in repo.ativos_para_coleta()}
    assert coleta["ITUB4.SA"] is SituacaoAtivo.OK


def test_reativar_usuario_acima_do_teto_corta_a_coleta_de_forma_deterministica(banco, repo):
    acesso = AcessoSqlite(sessao=banco.sessao)
    ids = [_novo_usuario(banco, f"membro{n}") for n in range(7)]
    total = 3
    for n, uid in enumerate(ids[:6]):
        m = banco.com_usuario(uid).mercado
        for i in range(min(LIMITE_PESSOAL, LIMITE_CODIGOS_COLETA - total)):
            m.adicionar_ativo(f"U{n}X{i}", "X", "acao", EscopoAtivo.PESSOAL)
            total += 1
    # o setimo enche a lista enquanto o ultimo esta desativado, e depois ele volta
    acesso.usuarios.atualizar(ids[5], estado="desativado")
    extra = banco.com_usuario(ids[6]).mercado
    for i in range(LIMITE_PESSOAL):
        try:
            extra.adicionar_ativo(f"Z{i}", "X", "acao", EscopoAtivo.PESSOAL)
        except LimiteColeta:
            break
    assert len(repo.ativos_para_coleta()) == LIMITE_CODIGOS_COLETA
    acesso.usuarios.atualizar(ids[5], estado="ativo")  # agora passaria de 120
    primeira = [x.codigo for x in repo.ativos_para_coleta()]
    assert len(primeira) == LIMITE_CODIGOS_COLETA
    assert primeira[:3] == ["^BVSP", "USDBRL=X", "^GSPC"]  # a casa nunca e cortada
    assert [x.codigo for x in repo.ativos_para_coleta()] == primeira
