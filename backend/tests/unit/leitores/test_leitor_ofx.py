"""Leitor OFX (RF-01, RNF-02, RNF-05). Somente dados falsos."""

import json
import re
import socket
import time
from datetime import date
from pathlib import Path

import pytest

from assistente.adaptadores.leitores.ofx import LeitorOfx
from assistente.portas.leitor_extrato import ExtratoInvalido, FormatoNaoSuportado

EXEMPLOS = Path(__file__).resolve().parents[3] / "exemplos"
ESPERADO = json.loads((EXEMPLOS / "esperado.json").read_text(encoding="utf-8"))

CABECALHO_V1 = (
    "OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nSECURITY:NONE\nENCODING:USASCII\n"
    "CHARSET:{charset}\nCOMPRESSION:NONE\nOLDFILEUID:NONE\nNEWFILEUID:NONE\n\n"
)


def stmttrn(
    valor: str = "-12.00",
    data: str = "20261106120000[-3:BRT]",
    fitid: str | None = "1",
    nome: str | None = None,
    memo: str | None = "CAFE FICTICIO",
) -> str:
    partes = ["<STMTTRN>", "<TRNTYPE>DEBIT", f"<DTPOSTED>{data}", f"<TRNAMT>{valor}"]
    if fitid is not None:
        partes.append(f"<FITID>{fitid}")
    if nome is not None:
        partes.append(f"<NAME>{nome}")
    if memo is not None:
        partes.append(f"<MEMO>{memo}")
    partes.append("</STMTTRN>")
    return "\n".join(partes)


def stmtrs(transacoes: str, acctid: str = "00099999-9", ledger: bool = True) -> str:
    saldo = "<LEDGERBAL><BALAMT>100.00<DTASOF>20261126235959[-3:BRT]</LEDGERBAL>" if ledger else ""
    return (
        "<STMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS><STMTRS><CURDEF>BRL"
        f"<BANKACCTFROM><BANKID>999<ACCTID>{acctid}<ACCTTYPE>CHECKING</BANKACCTFROM>"
        f"<BANKTRANLIST><DTSTART>20261101<DTEND>20261130\n{transacoes}\n</BANKTRANLIST>"
        f"{saldo}</STMTRS></STMTTRNRS>"
    )


def ofx_v1(*transacoes: str, charset: str = "1252", corpo: str | None = None) -> str:
    if corpo is None:
        corpo = f"<BANKMSGSRSV1>{stmtrs(chr(10).join(transacoes))}</BANKMSGSRSV1>"
    return (
        CABECALHO_V1.format(charset=charset)
        + "<OFX><SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS>"
        + "<DTSERVER>20261126120000[-3:BRT]<LANGUAGE>POR</SONRS></SIGNONMSGSRSV1>\n"
        + corpo
        + "\n</OFX>\n"
    )


def ler(texto: str, encoding: str = "cp1252"):
    return LeitorOfx().ler(texto.encode(encoding))


@pytest.fixture(scope="module")
def extrato_exemplo():
    return LeitorOfx().ler((EXEMPLOS / "extrato_exemplo.ofx").read_bytes())


# ---------- exemplos/ x esperado.json ----------


def test_exemplo_bate_com_esperado(extrato_exemplo):
    esperado = ESPERADO["arquivos"]["extrato_exemplo.ofx"]
    valores = [t.valor_centavos for t in extrato_exemplo.transacoes]
    assert len(extrato_exemplo.transacoes) == esperado["total_transacoes"]
    assert sum(v for v in valores if v > 0) == esperado["soma_creditos_centavos"]
    assert sum(v for v in valores if v < 0) == esperado["soma_debitos_centavos"]
    assert sum(valores) == esperado["soma_liquida_centavos"]
    lidas = [
        (t.data.isoformat(), t.descricao, t.valor_centavos) for t in extrato_exemplo.transacoes
    ]
    assert lidas == [
        (t["data"], t["descricao"], t["valor_centavos"]) for t in esperado["transacoes"]
    ]


def test_exemplo_conta_saldo_e_fitid(extrato_exemplo):
    assert extrato_exemplo.formato == "ofx"
    assert extrato_exemplo.banco == ESPERADO["conta"]["bankid"]
    assert extrato_exemplo.numero_conta == ESPERADO["conta"]["acctid"]
    ledger = ESPERADO["arquivos"]["extrato_exemplo.ofx"]["saldo_ledger"]
    (saldo,) = extrato_exemplo.saldos
    assert (saldo.data.isoformat(), saldo.valor_centavos) == (
        ledger["data"],
        ledger["valor_centavos"],
    )
    fitids = [t.fitid for t in extrato_exemplo.transacoes]
    assert all(fitids) and len(set(fitids)) == len(fitids)
    assert [t.ordem for t in extrato_exemplo.transacoes] == list(range(len(fitids)))
    assert all(type(t.valor_centavos) is int for t in extrato_exemplo.transacoes)


def test_cafes_identicos_no_mesmo_dia_aparecem_duas_vezes(extrato_exemplo):
    cafes = [
        t
        for t in extrato_exemplo.transacoes
        if t.data == date(2026, 11, 6) and t.descricao == "CAFE DO PONTO"
    ]
    assert len(cafes) == 2
    assert cafes[0].valor_centavos == cafes[1].valor_centavos == -1200
    assert cafes[0].fitid != cafes[1].fitid


def test_exemplo_cp1252_decodifica_acentos(extrato_exemplo):
    assert extrato_exemplo.transacoes[5].descricao == "PADARIA SÃO JOSÉ"


# ---------- datas, valores, descricao, encodings ----------


@pytest.mark.parametrize(
    ("bruto", "esperada"),
    [
        ("20261003230000[-3:BRT]", date(2026, 10, 3)),  # 02:00 UTC do dia 4: mantem dia 3
        ("20261003000000[-3:BRT]", date(2026, 10, 3)),
        ("20261003", date(2026, 10, 3)),
        ("20261003120000.000[-03:BRT]", date(2026, 10, 3)),
        ("20261003120000", date(2026, 10, 3)),
    ],
)
def test_data_local_como_escrita_pelo_banco(bruto, esperada):
    (t,) = ler(ofx_v1(stmttrn(data=bruto))).transacoes
    assert t.data == esperada
    assert type(t.data) is date


@pytest.mark.parametrize(
    ("bruto", "centavos"),
    [("-12.00", -1200), ("3800.5", 380050), ("0.01", 1), ("-1400", -140000), ("-21,90", -2190)],
)
def test_valor_em_centavos_sem_float(bruto, centavos):
    (t,) = ler(ofx_v1(stmttrn(valor=bruto))).transacoes
    assert t.valor_centavos == centavos
    assert type(t.valor_centavos) is int


@pytest.mark.parametrize("bruto", ["-12.345", "abc", "1.234,56", "--1"])
def test_valor_invalido_sem_vazar_conteudo(bruto):
    with pytest.raises(ExtratoInvalido) as erro:
        ler(ofx_v1(stmttrn(valor=bruto, memo="LOJA SIGILOSA")))
    assert erro.value.coluna == "TRNAMT"
    assert bruto not in str(erro.value)
    assert "SIGILOSA" not in str(erro.value)


@pytest.mark.parametrize("bruto", ["20261302120000", "2026-10-03", "20260230", "ontem"])
def test_data_invalida(bruto):
    with pytest.raises(ExtratoInvalido) as erro:
        ler(ofx_v1(stmttrn(data=bruto)))
    assert erro.value.coluna == "DTPOSTED"
    assert bruto not in str(erro.value)


@pytest.mark.parametrize(
    ("nome", "memo", "descricao"),
    [
        (None, "SO MEMO", "SO MEMO"),
        ("SO NAME", None, "SO NAME"),
        ("PIX ENVIADO", "JOAO FICTICIO", "PIX ENVIADO JOAO FICTICIO"),
        ("UBER", "UBER *TRIP", "UBER *TRIP"),
        ("UBER *TRIP SAO PAULO", "uber *trip", "UBER *TRIP SAO PAULO"),
        ("A &amp; B", None, "A & B"),
    ],
)
def test_regra_da_descricao_name_memo(nome, memo, descricao):
    (t,) = ler(ofx_v1(stmttrn(nome=nome, memo=memo))).transacoes
    assert t.descricao == descricao


def test_sem_name_nem_memo_e_invalido():
    with pytest.raises(ExtratoInvalido):
        ler(ofx_v1(stmttrn(nome=None, memo=None)))


def test_fitid_opcional():
    (t,) = ler(ofx_v1(stmttrn(fitid=None))).transacoes
    assert t.fitid is None


def test_charset_latin1():
    texto = ofx_v1(stmttrn(memo="AÇOUGUE ÁGUA"), charset="ISO-8859-1")
    (t,) = ler(texto, encoding="latin-1").transacoes
    assert t.descricao == "AÇOUGUE ÁGUA"


def test_sem_ledgerbal_nao_tem_saldo():
    corpo = f"<BANKMSGSRSV1>{stmtrs(stmttrn(), ledger=False)}</BANKMSGSRSV1>"
    assert ler(ofx_v1(corpo=corpo)).saldos == ()


def test_extrato_sem_transacoes_e_valido():
    extrato = ler(ofx_v1())
    assert extrato.transacoes == ()
    assert extrato.numero_conta == "00099999-9"


def ofx_v2(*transacoes: str) -> str:
    corpo = ofx_v1(*transacoes).split("<OFX>", 1)[1]
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
        '<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE"'
        ' NEWFILEUID="NONE"?>\n<OFX>' + corpo
    )
    # OFX 2.x e XML: toda tag de dado precisa de fechamento.
    return re.sub(r"<([A-Z0-9.]+)>([^<\n]+)", r"<\1>\2</\1>", xml)


@pytest.mark.parametrize("bom", [b"", b"\xef\xbb\xbf"])
def test_ofx_v2_xml(bom):
    (t,) = LeitorOfx().ler(bom + ofx_v2(stmttrn(valor="-5.50")).encode("utf-8")).transacoes
    assert (t.data, t.valor_centavos, t.descricao) == (date(2026, 11, 6), -550, "CAFE FICTICIO")


def test_ofx_v1_com_bom():
    (t,) = LeitorOfx().ler(b"\xef\xbb\xbf" + ofx_v1(stmttrn()).encode("cp1252")).transacoes
    assert t.valor_centavos == -1200


# ---------- formatos nao suportados e corrompidos ----------


def test_cartao_de_credito_nao_suportado():
    corpo = (
        "<CREDITCARDMSGSRSV1><CCSTMTTRNRS><TRNUID>1<STATUS><CODE>0<SEVERITY>INFO</STATUS>"
        "<CCSTMTRS><CURDEF>BRL<CCACCTFROM><ACCTID>4111</CCACCTFROM>"
        f"<BANKTRANLIST><DTSTART>20261101<DTEND>20261130{stmttrn()}</BANKTRANLIST>"
        "</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1>"
    )
    with pytest.raises(FormatoNaoSuportado) as erro:
        ler(ofx_v1(corpo=corpo))
    assert "cartao de credito" in str(erro.value)


def test_mais_de_uma_conta_nao_suportado():
    corpo = (
        f"<BANKMSGSRSV1>{stmtrs(stmttrn(), acctid='111')}"
        f"{stmtrs(stmttrn(), acctid='222')}</BANKMSGSRSV1>"
    )
    with pytest.raises(FormatoNaoSuportado):
        ler(ofx_v1(corpo=corpo))


def test_sem_bankmsgsrsv1_e_invalido():
    with pytest.raises(ExtratoInvalido):
        ler(ofx_v1(corpo=""))


@pytest.mark.parametrize(
    "corromper",
    [
        lambda b: b"",
        lambda b: b"   \n",
        lambda b: b"isto nao e um OFX",
        lambda b: b[: len(b) // 2],
        lambda b: b[: b.index(b"</STMTTRN>") + len(b"</STMTTRN>")],  # truncado entre lancamentos
        lambda b: b.replace(b"</STMTTRN>", b"</STMTTRNX>", 1),
        lambda b: b.replace(b"</OFX>", b""),
        lambda b: b.replace(b"OFXHEADER:100", b"OFXHEADER:XYZ"),
        lambda b: b.replace(b"<TRNAMT>-50.00", b"<TRNAMT>", 1),
        lambda b: b.replace(b"CHARSET:1252", b"CHARSET:NONE"),  # utf-8 invalido
        lambda b: b.replace(b"<ACCTID>00012345-6", b"<ACCTID>"),
    ],
)
def test_ofx_corrompido(corromper):
    original = (EXEMPLOS / "extrato_exemplo.ofx").read_bytes()
    with pytest.raises(ExtratoInvalido) as erro:
        LeitorOfx().ler(corromper(original))
    vazado = textos_da_excecao(erro.value)
    for sensivel in ("00012345", "SUPERMERCADO", "PADARIA", "-50.00", "1629"):
        assert sensivel not in vazado
    assert erro.value.__context__ is None and erro.value.__cause__ is None


def textos_da_excecao(exc: BaseException | None, vistos: set[int] | None = None) -> str:
    """Tudo o que a excecao carrega (str, args, atributos, __context__, __cause__)."""
    vistos = set() if vistos is None else vistos
    if exc is None or id(exc) in vistos:
        return ""
    vistos.add(id(exc))
    partes = [str(exc), repr(exc), *map(repr, exc.args), *map(repr, vars(exc).values())]
    partes.append(textos_da_excecao(exc.__context__, vistos))
    partes.append(textos_da_excecao(exc.__cause__, vistos))
    return "\n".join(partes)


SENTINELA = "SENTINELA7731"


@pytest.mark.parametrize(
    "conteudo",
    [
        # texto "solto" apos tag de fechamento -> ParseError do ofxtools cita o texto
        ofx_v1(stmttrn()).replace("</STMTTRN>", f"</STMTTRN>{SENTINELA}").encode("cp1252"),
        # cabecalho invalido -> OFXHeaderError cita o cabecalho
        ofx_v1(stmttrn()).replace("DATA:OFXSGML", f"DATA:{SENTINELA}").encode("cp1252"),
        # CHARSET:NONE (utf-8) com bytes cp1252 -> UnicodeDecodeError.object = arquivo inteiro
        ofx_v1(stmttrn(memo=f"{SENTINELA} AÇAÍ"), charset="NONE").encode("cp1252"),
        # XML 2.x malformado -> erro do expat
        ofx_v2(stmttrn(memo=SENTINELA)).replace("</MEMO>", "</MEMOX>").encode("utf-8"),
        ofx_v1(stmttrn(valor=f"{SENTINELA}")).encode("cp1252"),
        ofx_v1(stmttrn(data=f"20260230{SENTINELA}")).encode("cp1252"),
    ],
)
def test_erro_nao_carrega_conteudo_nem_na_cadeia(conteudo):
    assert SENTINELA.encode() in conteudo
    with pytest.raises(ExtratoInvalido) as erro:
        LeitorOfx().ler(conteudo)
    assert SENTINELA not in textos_da_excecao(erro.value)
    assert erro.value.__context__ is None and erro.value.__cause__ is None


# ---------- DoS: regex lentas do ofxtools (RNF-05) ----------

CABECALHO_OK = CABECALHO_V1.format(charset="1252").encode("ascii")
UM_MB = 1_000_000


@pytest.mark.parametrize(
    "conteudo",
    [
        CABECALHO_OK + b"<OFX>" + b"<A><![CDATA[" * (UM_MB // 12),  # CDATA quadratico
        b"<A><![CDATA[" * (UM_MB // 12),
        b"X\r\n" + b" " * UM_MB,  # \s* do cabecalho V1 (search)
        b"X\r\n" + (b" " * 4000 + b"<>") * (UM_MB // 4002),  # espacos sob o limite de token
        b"OFXHEADER:100\r\n" + (b" " * 4000 + b"<>") * (UM_MB // 4002),
        b"<?xml" + (b" " * 4000 + b"<>") * (UM_MB // 4002) + b"?>",  # \s adjacentes do XML_REGEX
        b'<?xml version = "1.0"' + b" " * 100 + b"?>" + b"<A>" * (UM_MB // 3),
        CABECALHO_OK + b"<OFX>" + b"A" * UM_MB,  # token gigante
        CABECALHO_OK + b"<OFX>" + b"<!" + b" " * 4000 + b"<>" * (UM_MB // 2),
    ],
)
def test_entrada_maliciosa_rejeitada_rapido(conteudo):
    inicio = time.perf_counter()
    with pytest.raises(ExtratoInvalido):
        LeitorOfx().ler(conteudo)
    assert time.perf_counter() - inicio < 1.0


# ---------- seguranca XML (RNF-05) ----------


@pytest.fixture
def sem_rede(monkeypatch):
    tentativas = []

    def bloquear(*args, **kwargs):
        tentativas.append(args)
        raise AssertionError("acesso a rede proibido no teste")

    monkeypatch.setattr(socket, "create_connection", bloquear)
    monkeypatch.setattr(socket.socket, "connect", bloquear)
    return tentativas


XXE_V2 = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<!DOCTYPE OFX [<!ENTITY xxe SYSTEM "http://exemplo.invalid/segredo">]>\n'
    '<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>\n'
    "<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST><STMTTRN>"
    "<MEMO>&xxe;</MEMO></STMTTRN></BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>"
)
BILLION_LAUGHS = (
    '<?xml version="1.0"?>\n<!DOCTYPE lolz [<!ENTITY lol "lol">'
    '<!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">'
    '<!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">]>\n'
    "<OFX><MEMO>&lol3;</MEMO></OFX>"
)


@pytest.mark.parametrize(
    "conteudo",
    [
        XXE_V2,
        BILLION_LAUGHS,
        XXE_V2.replace("<!DOCTYPE", "<!doctype"),
        ofx_v1(stmttrn()).replace("<OFX>", '<!DOCTYPE OFX SYSTEM "file:///etc/passwd"><OFX>'),
        ofx_v1(stmttrn()).replace("<OFX>", '<!ENTITY x SYSTEM "http://exemplo.invalid/"><OFX>'),
    ],
)
def test_dtd_e_entidades_rejeitados_sem_rede(conteudo, sem_rede):
    with pytest.raises(ExtratoInvalido) as erro:
        LeitorOfx().ler(conteudo.encode("utf-8"))
    assert "DTD" in str(erro.value)
    assert "exemplo.invalid" not in str(erro.value)
    assert sem_rede == []


def test_conteudo_precisa_ser_bytes():
    with pytest.raises(TypeError):
        LeitorOfx().ler("texto")  # type: ignore[arg-type]
