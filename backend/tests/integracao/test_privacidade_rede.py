"""RNF-01: uma coleta COMPLETA de mercado so manda para fora codigos de serie e tickers.

Roda o worker de verdade (`worker.executar` + coletores BCB, Yahoo e RSS reais) com a rede
interceptada por `httpx.MockTransport` (`mercado_ficticio.RedeFicticia`) e sockets/DNS reais
bloqueados. O banco tem transacoes, categoria, meta e conta com textos e valores
MARCADORES; o teste confere que:
- so saem requisicoes GET para `api.bcb.gov.br`, `query1.finance.yahoo.com` e o host do
  feed cadastrado, sem corpo, sem cookie e com User-Agent generico;
- caminhos e parametros sao so codigos de serie do SGS, tickers da lista, intervalo e datas;
- nenhum marcador (descricao, valor, categoria, conta/perfil) aparece em nenhuma
  requisicao, nem no prompt enviado a IA do resumo do dia, nem nos fatos gravados.

Fase 3a (RF-11): dois usuarios ativos, cada um com dados marcadores e lista pessoal (com um
ticker em comum). A coleta unica pede cada ticker UMA vez, e so tickers saem do PC; o
resumo do dia continua so com a lista da casa.
"""

import json
import re
import socket
from datetime import UTC, date, datetime
from pathlib import Path
from urllib.parse import unquote

import httpx
import pytest
from mercado_ficticio import (
    FEED_FICTICIO,
    HOST_BCB,
    HOST_FEED,
    HOST_YAHOO,
    IP_FICTICIO,
    RedeFicticia,
)

from assistente import worker
from assistente.adaptadores.ia.falsa import ClassificadorFalso
from assistente.adaptadores.ia.redator_lmstudio import RedatorLMStudio
from assistente.adaptadores.mercado.rede_segura import USER_AGENT
from assistente.adaptadores.sqlite import abrir_banco
from assistente.adaptadores.sqlite.acesso import AcessoSqlite
from assistente.aplicacao.briefing import gancho_briefing
from assistente.dominio.categoria import TipoCategoria
from assistente.dominio.mercado import INDICADORES_BCB, TipoAtivo
from assistente.dominio.transacao import Estado, Origem
from assistente.portas.fila import TIPO_COLETAR_MERCADO, StatusTarefa
from assistente.portas.mercado import EscopoAtivo
from assistente.portas.repositorio import NovaTransacao

# Textos e valores que NUNCA podem sair do PC.
DESCRICAO = "PADARIA MARCADORSIGILOALFA"
CATEGORIA = "CategoriaMarcadoraBeta"
APELIDO_CONTA = "PerfilMarcadorGama"
NUMERO_CONTA = "0098765-4"
VALOR_CENTAVOS = -9_876_543
META_CENTAVOS = 7_654_321
PERFIL_CSV = "PerfilCsvMarcadorDelta"
TEXTOS_PROIBIDOS = (
    DESCRICAO,
    "MARCADORSIGILOALFA",
    CATEGORIA,
    APELIDO_CONTA,
    PERFIL_CSV,
    NUMERO_CONTA,
    "0098765",
    "00987654",
)
NUMEROS_PROIBIDOS = (
    "9876543",
    "98765,43",
    "98.765,43",
    "98765.43",
    "7654321",
    "76543,21",
    "76.543,21",
    "76543.21",
)

EXEMPLOS = Path(__file__).resolve().parents[2] / "exemplos"
IA_URL = "http://127.0.0.1:1235/v1"
SERIES_SGS = {ind.sgs for ind in INDICADORES_BCB}
PARAMETROS_BCB = {"formato", "dataInicial", "dataFinal"}
DATA_BR = re.compile(r"^\d{2}/\d{2}/\d{4}$")
CAMINHO_BCB = re.compile(r"^/dados/serie/bcdata\.sgs\.(\d+)/dados(?:/ultimos/(\d+))?$")
CAMINHO_YAHOO = re.compile(r"^/v8/finance/chart/([^/]+)$")
CABECALHOS_PERMITIDOS = {"host", "user-agent", "accept", "accept-encoding", "connection"}


class RedeReal(AssertionError):
    pass


@pytest.fixture(autouse=True)
def bloquear_rede(monkeypatch: pytest.MonkeyPatch) -> None:
    def proibido(*_: object, **__: object) -> None:
        raise RedeReal("acesso real a rede no teste de privacidade")

    monkeypatch.setattr(socket.socket, "connect", proibido)
    monkeypatch.setattr(socket.socket, "connect_ex", proibido)
    monkeypatch.setattr(socket, "getaddrinfo", proibido)
    monkeypatch.setattr(socket, "create_connection", proibido)


class IALocalFalsa:
    """Servidor OpenAI-compativel falso: guarda o corpo de cada pedido (o prompt)."""

    def __init__(self) -> None:
        self.pedidos: list[httpx.Request] = []

    def __call__(self, requisicao: httpx.Request) -> httpx.Response:
        self.pedidos.append(requisicao)
        if requisicao.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "modelo-falso"}]})
        conteudo = json.dumps({"frases": ["Dia de mercado sem grandes novidades."]})
        return httpx.Response(200, json={"choices": [{"message": {"content": conteudo}}]})


def _semear_dados_do_usuario(banco, sufixo: str = "") -> None:
    conta = banco.contas.obter_ou_criar_conta("001", NUMERO_CONTA, APELIDO_CONTA)
    imp = banco.importacoes.criar_importacao(conta.id, "ofx", "arq-marcador")
    categoria = banco.categorias.criar(CATEGORIA, TipoCategoria.SAIDA)
    tid, _ = banco.transacoes.inserir_se_nova(
        NovaTransacao(
            conta_id=conta.id,
            importacao_id=imp.id,
            formato="ofx",
            data=date(2026, 11, 20),
            descricao=DESCRICAO,
            descricao_hash="dh-marcador",
            descricao_regra=DESCRICAO,
            valor_centavos=VALOR_CENTAVOS,
            hash_unico=f"marcador-1{sufixo}",  # hash_unico e global
        )
    )
    banco.transacoes.atualizar_categoria(tid, categoria.id, Origem.USUARIO, Estado.CLASSIFICADA)
    banco.orcamentos.definir(categoria.id, META_CENTAVOS)


def _texto_da_requisicao(r: httpx.Request) -> str:
    cabecalhos = "\n".join(f"{k}: {v}" for k, v in r.headers.items())
    corpo = r.content.decode("utf-8", errors="replace")
    url = str(r.url)
    return f"{r.method} {url}\n{unquote(url)}\n{cabecalhos}\n{corpo}"


def _sem_marcadores(texto: str, onde: str) -> None:
    for proibido in (*TEXTOS_PROIBIDOS, *NUMEROS_PROIBIDOS):
        assert proibido.lower() not in texto.lower(), f"{proibido!r} vazou em {onde}"


def test_coleta_completa_so_envia_codigos_de_serie_e_tickers(tmp_path, monkeypatch):
    hoje = date.today()
    # Um perfil CSV com nome marcador na pasta de perfis configurada.
    perfis = tmp_path / "perfis_csv"
    perfis.mkdir()
    modelo = (EXEMPLOS / "perfis_csv" / "exemplo.toml").read_bytes()
    (perfis / f"{PERFIL_CSV}.toml").write_bytes(modelo)
    monkeypatch.setenv("ASSISTENTE_PERFIS_DIR", str(perfis))
    banco = abrir_banco(tmp_path / "rede.db", segredo="segredo-de-teste", usuario_id=1)
    ia = IALocalFalsa()
    redator = RedatorLMStudio(
        IA_URL, "modelo-falso", cliente=httpx.Client(transport=httpx.MockTransport(ia))
    )
    rede = RedeFicticia(hoje=lambda: hoje)
    try:
        acesso = AcessoSqlite(sessao=banco.sessao)
        acesso.usuarios.ativar_pendente(1, "dono", None, "hash-ficticio")
        b = banco.com_usuario(acesso.usuarios.criar("membro.b", None, "membro", "hash-f").id)
        _semear_dados_do_usuario(banco)
        b.categorias.semear_padrao()
        _semear_dados_do_usuario(b, "-b")
        banco.mercado.adicionar_ativo("PETR4.SA", "Acao ficticia", TipoAtivo.ACAO)
        banco.mercado.adicionar_ativo("ITUB4.SA", "Pessoal A", TipoAtivo.ACAO, EscopoAtivo.PESSOAL)
        b.mercado.adicionar_ativo("ITUB4.SA", "Pessoal B", TipoAtivo.ACAO, EscopoAtivo.PESSOAL)
        b.mercado.adicionar_ativo("VALE3.SA", "Pessoal B", TipoAtivo.ACAO, EscopoAtivo.PESSOAL)
        banco.mercado.adicionar_fonte("Feed ficticio", FEED_FICTICIO)
        casa = {a.codigo for a in banco.mercado.listar_ativos(somente_ativos=True)}
        tickers = casa | {"ITUB4.SA", "VALE3.SA"}
        tarefa_id = banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)

        processadas = worker.executar(
            banco,
            ClassificadorFalso(),
            uma_vez=True,
            fontes=rede.fontes(),
            apos_coleta=gancho_briefing(banco.mercado, redator, relogio=lambda: datetime.now(UTC)),
        )

        assert processadas == 1
        assert banco.fila.obter_tarefa(tarefa_id).status is StatusTarefa.CONCLUIDA
        assert [(c.fonte, c.erro) for c in banco.mercado.listar_coletas() if c.erro] == []
        briefing = banco.mercado.ultimo_briefing()
        assert briefing is not None
        fatos = json.dumps(briefing.fatos, ensure_ascii=False)
        _sem_marcadores(fatos, "fatos do briefing")
        assert "ITUB4.SA" not in fatos and "VALE3.SA" not in fatos  # so a casa
        assert banco.mercado.listar_noticias()  # o feed foi lido
    finally:
        redator.close()
        banco.fechar()

    # --- toda requisicao de coleta: host, metodo, cabecalhos, caminho e parametros
    sgs_pedidos: set[int] = set()
    tickers_pedidos: list[str] = []
    feeds_pedidos: set[str] = set()
    assert rede.requisicoes
    for r in rede.requisicoes:
        host = r.headers["host"]
        assert host in {HOST_BCB, HOST_YAHOO, HOST_FEED}, host
        assert r.url.host == IP_FICTICIO and r.url.scheme == "https" and r.url.port is None
        assert r.method == "GET" and r.content == b""
        assert set(r.headers.keys()) <= CABECALHOS_PERMITIDOS, r.headers.keys()
        assert r.headers["user-agent"] == USER_AGENT
        parametros = dict(r.url.params.multi_items())
        if host == HOST_BCB:
            m = CAMINHO_BCB.match(r.url.path)
            assert m is not None, r.url.path
            sgs_pedidos.add(int(m.group(1)))
            assert set(parametros) <= PARAMETROS_BCB and parametros["formato"] == "json"
            assert all(DATA_BR.match(parametros[k]) for k in parametros.keys() - {"formato"})
        elif host == HOST_YAHOO:
            m = CAMINHO_YAHOO.match(r.url.path)
            assert m is not None, r.url.path
            tickers_pedidos.append(unquote(m.group(1)))
            assert parametros["interval"] == "1d" and parametros["range"] in {"5y", "1mo"}
            assert set(parametros) == {"range", "interval"}
        else:
            feeds_pedidos.add(f"https://{host}{r.url.raw_path.decode()}")
        _sem_marcadores(_texto_da_requisicao(r), f"requisicao para {host}")

    # coleta completa: todas as series, todos os tickers e o feed cadastrado
    assert sgs_pedidos == SERIES_SGS
    assert sorted(tickers_pedidos) == sorted(tickers)  # cada ticker uma unica vez
    assert feeds_pedidos == {FEED_FICTICIO}

    # --- a IA do resumo do dia recebeu so fatos publicos
    redacoes = [p for p in ia.pedidos if p.url.path.endswith("/chat/completions")]
    assert len(redacoes) == 1
    prompt = redacoes[0].content.decode("utf-8")
    assert "Selic" in prompt or "selic" in prompt.lower()
    _sem_marcadores(prompt, "prompt da IA")
    decodificado = json.dumps(json.loads(prompt), ensure_ascii=False)
    _sem_marcadores(decodificado, "prompt da IA (decodificado)")
