"""Coletor de manchetes RSS 2.0 / Atom (RF-03, RNF-02): implementa `FonteNoticias`.

- Rede pelo `ClienteSeguro` (https, IP publico, 3 redirecionamentos, 2 MB, 10 s).
- XML so via `defusedxml` (entidades e referencias externas proibidas).
- Guarda SO titulo (texto puro: tags HTML removidas, entidades decodificadas),
  link (http/https valido) e data em UTC (ausente ou invalida -> `None`).
  Descricao, conteudo, autor e imagens sao descartados.
"""

import re
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from xml.etree.ElementTree import Element, ParseError

import defusedxml.ElementTree as DefusedET
from defusedxml import DefusedXmlException

from assistente.adaptadores.mercado.rede_segura import ClienteSeguro
from assistente.dominio.mercado import LinkInvalido, normalizar_link
from assistente.portas.mercado import ErroFonte, NovaNoticia

__all__ = ["MAXIMO_ITENS", "TAMANHO_MAXIMO_TITULO", "FonteRSS", "ler_feed", "texto_puro"]

MAXIMO_ITENS = 100
TAMANHO_MAXIMO_TITULO = 300
_ESPACOS = re.compile(r"\s+")
_SEM_TEXTO = frozenset({"script", "style"})


class _SoTexto(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.partes: list[str] = []
        self._ignorar = 0

    def handle_starttag(self, tag: str, attrs: object) -> None:
        if tag in _SEM_TEXTO:
            self._ignorar += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in _SEM_TEXTO and self._ignorar:
            self._ignorar -= 1

    def handle_data(self, data: str) -> None:
        if not self._ignorar:
            self.partes.append(data)


def texto_puro(bruto: str) -> str:
    """Texto puro: sem tags (nem conteudo de script/style), sem `<`/`>`, espacos colapsados."""
    leitor = _SoTexto()
    leitor.feed(bruto)
    leitor.close()
    # Entidades ja foram decodificadas uma vez pelo parser; `<` e `>` restantes (titulo
    # escapado duas vezes) sao removidos para que nenhum HTML chegue ao titulo final.
    texto = "".join(
        c for c in "".join(leitor.partes) if (c.isprintable() or c.isspace()) and c not in "<>"
    )
    return _ESPACOS.sub(" ", texto).strip()[:TAMANHO_MAXIMO_TITULO]


def _local(tag: object) -> str:
    return tag.rsplit("}", 1)[-1].lower() if isinstance(tag, str) else ""


def _filho(elemento: Element, *nomes: str) -> Element | None:
    for filho in elemento:
        if _local(filho.tag) in nomes:
            return filho
    return None


def _texto(elemento: Element | None) -> str:
    return "".join(elemento.itertext()) if elemento is not None else ""


def _link(item: Element) -> str | None:
    candidatos: list[str] = []
    for filho in item:
        if _local(filho.tag) != "link":
            continue
        href = filho.get("href")
        if href is not None:  # Atom
            if filho.get("rel", "alternate") == "alternate":
                candidatos.insert(0, href)
            else:
                candidatos.append(href)
        else:  # RSS
            candidatos.insert(0, _texto(filho))
    for bruto in candidatos:
        link = bruto.strip()
        try:
            normalizar_link(link)
        except LinkInvalido:
            continue
        return link
    return None


def _data(item: Element) -> datetime | None:
    for nome in ("pubdate", "published", "updated", "date", "issued", "modified"):
        bruto = _texto(_filho(item, nome)).strip()
        if not bruto:
            continue
        momento: datetime | None
        try:
            momento = datetime.fromisoformat(bruto)
        except ValueError:
            try:
                momento = parsedate_to_datetime(bruto)
            except (TypeError, ValueError, IndexError, OverflowError):
                momento = None
        if momento is None:
            continue
        if momento.tzinfo is None:
            momento = momento.replace(tzinfo=UTC)
        try:
            return momento.astimezone(UTC)
        except (OverflowError, ValueError):
            continue
    return None


def ler_feed(corpo: bytes) -> list[NovaNoticia]:
    """Itens de um feed RSS 2.0, RSS 1.0 (RDF) ou Atom. Falha -> `ErroFonte`."""
    try:
        raiz = DefusedET.fromstring(corpo)
    except DefusedXmlException:
        raise ErroFonte("rss:xml_proibido") from None
    except (ParseError, ValueError, UnicodeError):
        raise ErroFonte("rss:xml_invalido") from None
    if _local(raiz.tag) not in ("rss", "feed", "rdf"):
        raise ErroFonte("rss:formato")
    noticias: list[NovaNoticia] = []
    for item in raiz.iter():
        if _local(item.tag) not in ("item", "entry"):
            continue
        titulo = texto_puro(_texto(_filho(item, "title")))
        link = _link(item)
        if not titulo or link is None:
            continue
        noticias.append(NovaNoticia(titulo=titulo, link=link, publicada_em=_data(item)))
        if len(noticias) >= MAXIMO_ITENS:
            break
    return noticias


class FonteRSS:
    def __init__(self, rede: ClienteSeguro) -> None:
        self._rede = rede

    def buscar_noticias(self, url: str) -> list[NovaNoticia]:
        resposta = self._rede.obter(url)
        if resposta.status != 200:
            raise ErroFonte(f"rss:http_{resposta.status}")
        return ler_feed(resposta.corpo)
