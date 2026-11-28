"""Leitor de extrato OFX de conta corrente (RF-01, RNF-05).

Aceita OFX 1.x (SGML, tags de dado sem fechamento) e 2.x (XML) com
`BANKMSGSRSV1`. O cabecalho e a tokenizacao ficam a cargo do `ofxtools`
(que decodifica o corpo conforme o `CHARSET` do cabecalho: 1252 -> cp1252,
ISO-8859-1 -> latin-1, NONE -> utf-8; OFX 2.x e sempre utf-8). Os valores sao
lidos direto da arvore (sem `convert()` do ofxtools) para:

- manter a DATA COMO ESCRITA pelo banco: `20261003230000[-3:BRT]` -> 2026-10-03
  (sem converter para UTC, o que mudaria o dia de lancamentos noturnos);
- converter valores para centavos `int` via `Decimal`, sem float e sem
  arredondar (mais de 2 casas decimais -> `ExtratoInvalido`);
- tolerar desvios comuns de bancos (virgula decimal em `TRNAMT`, BOM UTF-8).

Descricao: usa `NAME` (ou `PAYEE/NAME`) e `MEMO`. Se so um existir, usa ele;
se um contiver o outro (ignorando maiusculas), usa o mais completo; senao junta
`"<NAME> <MEMO>"`. Sem nenhum dos dois -> `ExtratoInvalido`.

Seguranca (verificacoes lineares em `_verificar_seguranca`, ANTES do ofxtools):

- `<!DOCTYPE`/`<!ENTITY` rejeitados (nada e buscado na rede nem expandido); OFX 2.x
  tambem passa por `defusedxml` com DTD proibido;
- protecao contra regex com backtracking quadratico/polinomial do ofxtools 1.1.2:
  `<![CDATA[` rejeitado; trechos sem `<`/`>` limitados a `MAX_TOKEN` bytes;
  declaracao `<?xml ... ?>` limitada a `MAX_DECL_XML` bytes; e o cabecalho OFX 1.x
  precisa casar ancorado no inicio (o ofxtools usa `search`, que em cabecalho
  invalido testaria cada posicao).

Privacidade: mensagens de erro nunca incluem conteudo do arquivo, e os erros sao
levantados FORA dos blocos `except`, de modo que `__context__`/`__cause__` ficam
vazios (a excecao original, com trechos do arquivo, nao vai junto).
"""

import io
import logging
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from xml.etree.ElementTree import Element

import defusedxml.ElementTree as DefusedET
from defusedxml import DefusedXmlException
from ofxtools.header import XML_REGEX, OFXHeaderV1
from ofxtools.Parser import OFXTree, ParseError, TreeBuilder

from assistente.portas.leitor_extrato import (
    ExtratoInvalido,
    ExtratoLido,
    FormatoNaoSuportado,
    SaldoLido,
    TransacaoLida,
)

__all__ = ["MAX_DECL_XML", "MAX_TOKEN", "LeitorOfx"]

# O ofxtools registra trechos do arquivo em nivel DEBUG; nunca deixar vazar (RNF-01).
logging.getLogger("ofxtools").setLevel(logging.WARNING)

MAX_TOKEN = 4096
"""Tamanho maximo (bytes) de qualquer trecho entre `<`/`>` (texto ou nome de tag)."""
MAX_DECL_XML = 128
"""Tamanho maximo (bytes) da declaracao `<?xml ... ?>` do OFX 2.x."""

_BOM_UTF8 = b"\xef\xbb\xbf"
_DELIMITADOR_TAG = re.compile(rb"[<>]")
_DTD_OU_ENTIDADE = re.compile(rb"<!\s*(?:DOCTYPE|ENTITY)", re.IGNORECASE)
_CDATA = re.compile(rb"<!\[CDATA\[", re.IGNORECASE)
_XML_DECL = re.compile(rb"\s*<\?xml", re.IGNORECASE)
_DATA_OFX = re.compile(
    r"(?P<a>\d{4})(?P<m>\d{2})(?P<d>\d{2})"
    r"(?:\d{2}(?:\d{2}(?:\d{2}(?:\.\d{1,3})?)?)?)?"
    r"\s*(?:\[[+-]?\d{1,2}(?:\.\d{1,2})?(?::[A-Za-z]{1,10})?\])?",
    re.ASCII,
)
_VALOR_OFX = re.compile(r"[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)", re.ASCII)
_ENTIDADES_SGML = {"&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'"}
_ENTIDADE_SGML = re.compile("|".join(map(re.escape, _ENTIDADES_SGML)))

_CORROMPIDO = "OFX corrompido ou ilegivel"
_COM_DTD = "OFX com DTD ou entidades nao e permitido"


class LeitorOfx:
    """Le OFX de conta corrente; cartao/investimento -> `FormatoNaoSuportado`."""

    def ler(self, conteudo: bytes) -> ExtratoLido:
        if not isinstance(conteudo, bytes | bytearray):
            raise TypeError("conteudo deve ser bytes")
        conteudo = bytes(conteudo).removeprefix(_BOM_UTF8)
        if not conteudo.strip():
            raise ExtratoInvalido("arquivo vazio")
        _verificar_seguranca(conteudo)
        raiz = _parse(conteudo)

        if raiz.find(".//CREDITCARDMSGSRSV1") is not None:
            raise FormatoNaoSuportado("cartao de credito ainda nao suportado")
        banco_msgs = raiz.find("BANKMSGSRSV1")
        if banco_msgs is None:
            if raiz.find(".//INVSTMTMSGSRSV1") is not None:
                raise FormatoNaoSuportado("extrato de investimentos ainda nao suportado")
            raise ExtratoInvalido("OFX sem extrato de conta corrente (BANKMSGSRSV1)")

        extratos = banco_msgs.findall("STMTTRNRS/STMTRS")
        if not extratos:
            raise ExtratoInvalido("OFX sem dados de extrato (STMTRS)")

        contas: set[tuple[str, str]] = set()
        transacoes: list[TransacaoLida] = []
        saldos: list[SaldoLido] = []
        for stmtrs in extratos:
            contas.add(
                (
                    _obrigatorio(stmtrs, "BANKACCTFROM/BANKID"),
                    _obrigatorio(stmtrs, "BANKACCTFROM/ACCTID"),
                )
            )
            for stmttrn in stmtrs.findall("BANKTRANLIST/STMTTRN"):
                transacoes.append(_transacao(stmttrn, ordem=len(transacoes)))
            ledger = stmtrs.find("LEDGERBAL")
            if ledger is not None:
                saldos.append(
                    SaldoLido(
                        data=_data(_obrigatorio(ledger, "DTASOF"), "DTASOF"),
                        valor_centavos=_centavos(_obrigatorio(ledger, "BALAMT"), "BALAMT"),
                    )
                )
        if len(contas) > 1:
            raise FormatoNaoSuportado("OFX com mais de uma conta ainda nao suportado")
        (banco, numero_conta) = contas.pop()
        return ExtratoLido(
            formato="ofx",
            banco=banco,
            numero_conta=numero_conta,
            transacoes=tuple(transacoes),
            saldos=tuple(saldos),
        )


class _TreeBuilderEstrito(TreeBuilder):
    """Tokenizador do ofxtools que exige agregados balanceados e fechados.

    Sem isso, um arquivo truncado logo apos um `</STMTTRN>` (ou com tag de
    fechamento trocada) viraria um extrato parcial silencioso.
    """

    def __init__(self) -> None:
        super().__init__()
        self._abertas: list[str] = []

    def start(self, tag: str, attrs: dict[str, str]) -> Element:
        self._abertas.append(tag)
        return super().start(tag, attrs)

    def end(self, tag: str) -> Element:
        if not self._abertas or self._abertas.pop() != tag:
            raise ParseError("tags desbalanceadas")
        return super().end(tag)

    def close(self) -> Element:
        if self._abertas:
            raise ParseError("tags sem fechamento")
        return super().close()


def _primeira_linha_e_cabecalho_v1(conteudo: bytes) -> tuple[str, str] | None:
    """Reproduz a leitura do `ofxtools.header.parse_header`.

    Devolve a primeira linha nao vazia e o "cabecalho bruto" OFX 1.x exatamente
    como o ofxtools os monta (linha + 8 linhas seguintes), ou None se nao houver
    linha com conteudo nas 8 primeiras.
    """
    fonte = io.BytesIO(conteudo)
    for _ in range(8):
        bruta = fonte.readline()
        if not bruta:
            return None
        linha = bruta.decode("ascii", "replace")
        if linha.strip():
            break
    else:
        return None
    seguintes = b"".join(fonte.readline() for _ in range(8))
    return linha, linha + "\n" + seguintes.decode("ascii", "replace")


def _verificar_seguranca(conteudo: bytes) -> None:
    """Verificacoes lineares que evitam XXE e regex lentas no ofxtools (RNF-05)."""
    if _DTD_OU_ENTIDADE.search(conteudo):
        raise ExtratoInvalido(_COM_DTD)
    if _CDATA.search(conteudo):
        raise ExtratoInvalido("OFX com CDATA nao e suportado")
    if max(map(len, _DELIMITADOR_TAG.split(conteudo))) > MAX_TOKEN:
        raise ExtratoInvalido("OFX com campo ou tag longa demais")

    inicio = _primeira_linha_e_cabecalho_v1(conteudo)
    if inicio is None:
        raise ExtratoInvalido(_CORROMPIDO)
    linha, cabecalho_v1 = inicio
    if linha.startswith("<?xml"):
        # XML_REGEX tem quantificadores \s adjacentes: limitar a declaracao.
        if "?>" not in linha[:MAX_DECL_XML]:
            raise ExtratoInvalido(_CORROMPIDO)
    if XML_REGEX.match(linha) is None and OFXHeaderV1.regex.match(cabecalho_v1) is None:
        # O ofxtools faria `search` (cada posicao) num cabecalho invalido.
        raise ExtratoInvalido(_CORROMPIDO)

    if _XML_DECL.match(conteudo):
        motivo = None
        try:
            DefusedET.fromstring(conteudo, forbid_dtd=True)
        except DefusedXmlException:
            motivo = _COM_DTD
        except Exception:
            motivo = _CORROMPIDO
        if motivo is not None:  # fora do except: sem __context__ com trechos do arquivo
            raise ExtratoInvalido(motivo)


def _parse(conteudo: bytes) -> Element:
    arvore = OFXTree()
    falhou = False
    try:
        arvore.parse(io.BytesIO(conteudo), parser=_TreeBuilderEstrito())
    except Exception:
        # Mensagens do ofxtools citam trechos do arquivo: descartar por completo.
        falhou = True
    raiz = None if falhou else arvore.getroot()
    if raiz is None or raiz.tag != "OFX":
        raise ExtratoInvalido(_CORROMPIDO)
    return raiz


def _texto(no: Element, caminho: str) -> str | None:
    el = no.find(caminho)
    if el is None or el.text is None:
        return None
    texto = _ENTIDADE_SGML.sub(lambda m: _ENTIDADES_SGML[m[0]], el.text).strip()
    return texto or None


def _obrigatorio(no: Element, caminho: str) -> str:
    texto = _texto(no, caminho)
    if texto is None:
        raise ExtratoInvalido("campo obrigatorio ausente", coluna=caminho.rsplit("/", 1)[-1])
    return texto


def _data(texto: str, tag: str, motivo: str = "data invalida") -> date:
    m = _DATA_OFX.fullmatch(texto)
    data = None
    if m is not None:
        try:
            data = date(int(m["a"]), int(m["m"]), int(m["d"]))
        except ValueError:
            pass
    if data is None:
        raise ExtratoInvalido(motivo, coluna=tag)
    return data


def _centavos(texto: str, tag: str, motivo: str = "valor invalido") -> int:
    valor = None
    if _VALOR_OFX.fullmatch(texto):
        try:
            valor = Decimal(texto.replace(",", ".")) * 100
        except InvalidOperation:
            pass
    if valor is None:
        raise ExtratoInvalido(motivo, coluna=tag)
    if valor != valor.to_integral_value():  # nunca arredondar (RNF-02)
        raise ExtratoInvalido(f"{motivo}: mais de 2 casas decimais", coluna=tag)
    return int(valor)


def _descricao(stmttrn: Element, ordem: int) -> str:
    nome = _texto(stmttrn, "NAME") or _texto(stmttrn, "PAYEE/NAME")
    memo = _texto(stmttrn, "MEMO")
    if nome is None and memo is None:
        raise ExtratoInvalido(f"transacao {ordem + 1} sem descricao", coluna="NAME/MEMO")
    if nome is None or memo is None:
        return nome or memo or ""
    if nome.casefold() in memo.casefold():
        return memo
    if memo.casefold() in nome.casefold():
        return nome
    return f"{nome} {memo}"


def _transacao(stmttrn: Element, ordem: int) -> TransacaoLida:
    n = ordem + 1
    dtposted = _texto(stmttrn, "DTPOSTED")
    if dtposted is None:
        raise ExtratoInvalido(f"transacao {n} sem data", coluna="DTPOSTED")
    trnamt = _texto(stmttrn, "TRNAMT")
    if trnamt is None:
        raise ExtratoInvalido(f"transacao {n} sem valor", coluna="TRNAMT")
    return TransacaoLida(
        data=_data(dtposted, "DTPOSTED", f"data invalida na transacao {n}"),
        descricao=_descricao(stmttrn, ordem),
        valor_centavos=_centavos(trnamt, "TRNAMT", f"valor invalido na transacao {n}"),
        fitid=_texto(stmttrn, "FITID"),
        ordem=ordem,
    )
