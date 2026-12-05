"""Caso de uso do briefing (RF-06) sobre o SQLite, com redator FALSO. Sem rede."""

import json
import logging
from datetime import UTC, date, datetime, timedelta

import pytest

from assistente.adaptadores.ia.falsa import NUMERO_INVENTADO, RedatorFalso
from assistente.adaptadores.sqlite import abrir_banco
from assistente.aplicacao.briefing import gancho_briefing, gerar_briefing, ler_fatos
from assistente.dominio.briefing import MAX_ATIVOS
from assistente.dominio.categoria import TipoCategoria
from assistente.dominio.mercado import OrigemBriefing, Ponto, SituacaoAtivo, TipoAtivo
from assistente.portas.mercado import NovaNoticia
from assistente.portas.repositorio import NovaTransacao

AGORA = datetime(2026, 12, 4, 21, 30, tzinfo=UTC)
DESCRICAO_FICTICIA = "PADARIA FICTICIA ZETA"
CATEGORIA_FICTICIA = "Categoria Ficticia Exclusiva"
CONTA_FICTICIA = "Conta Ficticia Sigma"


class Relogio:
    def __init__(self) -> None:
        self.agora = AGORA

    def __call__(self) -> datetime:
        return self.agora


@pytest.fixture
def relogio():
    return Relogio()


@pytest.fixture
def banco(tmp_path, relogio):
    b = abrir_banco(tmp_path / "b.db", segredo="segredo-de-teste", relogio=relogio, usuario_id=1)
    yield b
    b.fechar()


def _mercado(banco) -> None:
    m = banco.mercado
    m.gravar_cotacoes("bcb:432", [Ponto(date(2026, 12, 3), 150000)])
    m.gravar_cotacoes("bcb:4389", [Ponto(date(2026, 12, 3), 149000)])
    m.gravar_cotacoes("bcb:1", [Ponto(date(2026, 12, 3), 54321)])  # PTAX (valor)
    ipca = [Ponto(date(2025, 12, 1), 4000)] + [
        Ponto(date(2026, mes, 1), 4000) for mes in range(1, 12)
    ]
    m.gravar_cotacoes("bcb:433", ipca)
    m.gravar_cotacoes(
        "yahoo:^BVSP",
        [
            Ponto(date(2025, 12, 3), 1_000_000_000),
            Ponto(date(2026, 12, 2), 1_200_000_000),
            Ponto(date(2026, 12, 3), 1_212_000_000),
        ],
    )
    m.gravar_cotacoes("yahoo:USDBRL=X", [Ponto(date(2026, 12, 3), 54321)])
    fonte = m.adicionar_fonte("Feed ficticio", "https://exemplo.invalid/feed.xml")
    m.gravar_noticias(
        fonte.id,
        [
            NovaNoticia(f"Manchete ficticia {i}", f"https://exemplo.invalid/{i}", AGORA)
            for i in range(10)
        ],
    )


def _dados_do_usuario(banco) -> None:
    conta = banco.contas.obter_ou_criar_conta("0001", None, CONTA_FICTICIA)
    imp = banco.importacoes.criar_importacao(conta.id, "csv", "arq-briefing")
    banco.transacoes.inserir_se_nova(
        NovaTransacao(
            conta_id=conta.id,
            importacao_id=imp.id,
            formato="csv",
            data=date(2026, 12, 3),
            descricao=DESCRICAO_FICTICIA,
            descricao_hash="dh-b",
            descricao_regra=DESCRICAO_FICTICIA,
            valor_centavos=-777_777,
            hash_unico="b-1",
        )
    )
    banco.categorias.criar(CATEGORIA_FICTICIA, TipoCategoria.SAIDA)


def test_ia_valida_grava_origem_ia_com_fatos(banco, relogio):
    _mercado(banco)
    redator = RedatorFalso()

    b = gerar_briefing(banco.mercado, redator, relogio=relogio)

    assert b.origem is OrigemBriefing.IA
    assert redator.chamadas == 1
    assert b.fatos["referencia"] == "04/12/2026"
    assert len(b.fatos["manchetes"]) == 8
    ibov = next(a for a in b.fatos["ativos"] if a["codigo"] == "^BVSP")
    assert (ibov["ultimo"], ibov["variacao_dia"], ibov["variacao_12m"]) == (
        "121.200,00",
        "+1,00%",
        "+21,20%",
    )
    ipca = next(i for i in b.fatos["indicadores"] if i["codigo"] == "ipca")
    assert ipca["valor"] == "0,40% no mês"
    assert "acumulado_12m" in ipca
    assert banco.mercado.ultimo_briefing() == b


def test_ia_que_inventa_numero_grava_deterministico(banco, relogio):
    _mercado(banco)
    b = gerar_briefing(banco.mercado, RedatorFalso("inventa"), relogio=relogio)
    assert b.origem is OrigemBriefing.DETERMINISTICO
    assert NUMERO_INVENTADO not in b.texto
    assert "121.200,00" in b.texto
    assert b.fatos["ativos"]  # fatos_json guardado mesmo sem a IA


@pytest.mark.parametrize("modo", ["offline", "timeout", "json_invalido"])
def test_ia_indisponivel_ou_invalida_grava_deterministico(banco, relogio, modo, caplog):
    caplog.set_level(logging.DEBUG)
    _mercado(banco)
    redator = RedatorFalso(modo)
    b = gerar_briefing(banco.mercado, redator, relogio=relogio)
    assert b.origem is OrigemBriefing.DETERMINISTICO
    assert redator.chamadas == (0 if modo == "offline" else 1)  # offline nem chama
    assert "Manchete ficticia" not in caplog.text


def test_sem_redator_e_sem_dados(banco, relogio):
    b = gerar_briefing(banco.mercado, None, relogio=relogio)
    assert b.origem is OrigemBriefing.DETERMINISTICO
    assert "ainda não há dados" in b.texto
    assert b.fatos["ativos"] == [] and b.fatos["manchetes"] == []


def test_ativo_nao_encontrado_fica_fora(banco, relogio):
    _mercado(banco)
    banco.mercado.marcar_situacao_ativo("USDBRL=X", SituacaoAtivo.NAO_ENCONTRADO)
    fatos = ler_fatos(banco.mercado, relogio())
    assert [a["codigo"] for a in fatos.ativos] == ["^BVSP"]


def test_fatos_sem_dado_de_transacao_categoria_ou_perfil(banco, relogio):
    _mercado(banco)
    _dados_do_usuario(banco)
    redator = RedatorFalso()

    b = gerar_briefing(banco.mercado, redator, relogio=relogio)

    enviados = redator.ultimo_pedido.sistema + redator.ultimo_pedido.fatos
    gravados = json.dumps(b.fatos, ensure_ascii=False)
    for proibido in (DESCRICAO_FICTICIA, CATEGORIA_FICTICIA, CONTA_FICTICIA, "7.777,77", "777777"):
        assert proibido not in enviados
        assert proibido not in gravados
        assert proibido not in b.texto
    assert set(b.fatos) == {"referencia", "indicadores", "ativos", "manchetes"}


def test_gancho_apos_coleta_gera_briefing(banco, relogio):
    _mercado(banco)
    gancho = gancho_briefing(banco.mercado, RedatorFalso(), relogio=relogio)
    gancho(object())
    relogio.agora += timedelta(hours=1)
    gancho(object())
    assert banco.mercado.ultimo_briefing().origem is OrigemBriefing.IA


def test_ptax_vai_como_valor_em_reais(banco, relogio):
    _mercado(banco)
    fatos = ler_fatos(banco.mercado, relogio())
    ptax = next(i for i in fatos.indicadores if i["codigo"] == "ptax")
    assert ptax["valor"] == "R$ 5,4321"
    assert "acumulado_12m" not in ptax


def test_ativos_ordenados_por_variacao_no_dia_e_cortados_em_12(banco, relogio):
    m = banco.mercado
    for a in m.listar_ativos():
        m.remover_ativo(a.id)
    variacoes = {}  # ticker -> fechamento do dia (base 100,0000)
    for i in range(15):
        codigo = f"T{i:02d}"
        m.adicionar_ativo(codigo, f"Ativo {i}", TipoAtivo.ACAO)
        fechamento = 1_000_000 + (i - 7) * 1_000 * (1 if i % 2 else -1)
        m.gravar_cotacoes(
            f"yahoo:{codigo}",
            [Ponto(date(2026, 12, 2), 1_000_000), Ponto(date(2026, 12, 3), fechamento)],
        )
        variacoes[codigo] = abs(fechamento - 1_000_000)
    m.adicionar_ativo("SEMVAR", "Sem variacao", TipoAtivo.ACAO)
    m.gravar_cotacoes("yahoo:SEMVAR", [Ponto(date(2026, 12, 3), 1_000_000)])

    fatos = ler_fatos(m, relogio())

    codigos = [a["codigo"] for a in fatos.ativos]
    assert len(codigos) == MAX_ATIVOS
    esperado = sorted(variacoes, key=lambda c: -variacoes[c])[:MAX_ATIVOS]
    assert codigos == esperado
    assert "SEMVAR" not in codigos  # sem variacao no dia vai por ultimo
