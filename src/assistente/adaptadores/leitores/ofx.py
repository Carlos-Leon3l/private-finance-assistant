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
- tolerar desvios comuns de bancos (virgula decimal em `TRNAMT`).

Descricao: usa `NAME` (ou `PAYEE/NAME`) e `MEMO`. Se so um existir, usa ele;
se um contiver o outro (ignorando maiusculas), usa o mais completo; senao junta
`"<NAME> <MEMO>"`. Sem nenhum dos dois -> `ExtratoInvalido`.

Seguranca: qualquer `<!DOCTYPE`/`<!ENTITY` e rejeitado ANTES de qualquer parse
(nada e buscado na rede nem expandido). OFX 2.x tambem passa por `defusedxml`
com DTD proibido. Mensagens de erro nunca incluem conteudo do arquivo, e as
excecoes internas sao descartadas (`from None`) para nao vazarem em logs.
"""

import io
import logging
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from xml.etree.ElementTree import Element

import defusedxml.ElementTree as DefusedET
from defusedxml import DefusedXmlException
from ofxtools.Parser import OFXTree, ParseError, TreeBuilder

from assistente.portas.leitor_extrato import (
    ExtratoInvalido,
    ExtratoLido,
    FormatoNaoSuportado,
    SaldoLido,
    TransacaoLida,
)

__all__ = ["LeitorOfx"]

# O ofxtools registra trechos do arquivo em nivel DEBUG; nunca deixar vazar (RNF-01).
logging.getLogger("ofxtools").setLevel(logging.WARNING)

_DTD_OU_ENTIDADE = re.compile(rb"<!\s*(?:DOCTYPE|ENTITY)", re.IGNORECASE)
_XML_DECL = re.compile(rb"^\s*<\?xml", re.IGNORECASE)
_DATA_OFX = re.compile(
    r"^(?P<a>\d{4})(?P<m>\d{2})(?P<d>\d{2})"
    r"(?:\d{2}(?:\d{2}(?:\d{2}(?:\.\d{1,3})?)?)?)?"
    r"\s*(?:\[[+-]?\d{1,2}(?:\.\d{1,2})?(?::[A-Za-z]{1,10})?\])?$",
    re.ASCII,
)
_VALOR_OFX = re.compile(r"^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$", re.ASCII)
_ENTIDADES_SGML = {"&lt;": "<", "&gt;": ">", "&amp;": "&", "&quot;": '"', "&apos;": "'"}
_ENTIDADE_SGML = re.compile("|".join(map(re.escape, _ENTIDADES_SGML)))


class LeitorOfx:
    """Le OFX de conta corrente; cartao/investimento -> `FormatoNaoSuportado`."""

    def ler(self, conteudo: bytes) -> ExtratoLido:
        if not isinstance(conteudo, bytes | bytearray):
            raise TypeError("conteudo deve ser bytes")
        conteudo = bytes(conteudo)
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


def _verificar_seguranca(conteudo: bytes) -> None:
    if _DTD_OU_ENTIDADE.search(conteudo):
        raise ExtratoInvalido("OFX com DTD ou entidades nao e permitido")
    if _XML_DECL.match(conteudo):
        try:
            DefusedET.fromstring(conteudo, forbid_dtd=True)
        except DefusedXmlException:
            raise ExtratoInvalido("OFX com DTD ou entidades nao e permitido") from None
        except Exception:
            raise ExtratoInvalido("OFX corrompido ou ilegivel") from None


def _parse(conteudo: bytes) -> Element:
    arvore = OFXTree()
    try:
        arvore.parse(io.BytesIO(conteudo), parser=_TreeBuilderEstrito())
    except Exception:
        # Mensagens do ofxtools citam trechos do arquivo: descartar.
        raise ExtratoInvalido("OFX corrompido ou ilegivel") from None
    raiz = arvore.getroot()
    if raiz is None or raiz.tag != "OFX":
        raise ExtratoInvalido("OFX corrompido ou ilegivel")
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
    m = _DATA_OFX.match(texto)
    if m is None:
        raise ExtratoInvalido(motivo, coluna=tag)
    try:
        return date(int(m["a"]), int(m["m"]), int(m["d"]))
    except ValueError:
        raise ExtratoInvalido(motivo, coluna=tag) from None


def _centavos(texto: str, tag: str, motivo: str = "valor invalido") -> int:
    if not _VALOR_OFX.match(texto):
        raise ExtratoInvalido(motivo, coluna=tag)
    try:
        valor = Decimal(texto.replace(",", ".")) * 100
    except InvalidOperation:
        raise ExtratoInvalido(motivo, coluna=tag) from None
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
