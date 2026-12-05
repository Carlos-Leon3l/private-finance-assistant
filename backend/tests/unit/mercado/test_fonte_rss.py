import re
from dataclasses import fields
from datetime import UTC, datetime

import httpx
import pytest
from apoio_mercado import ler_fixture, montar_cliente

from assistente.adaptadores.mercado.rss import FonteRSS, ler_feed, texto_puro
from assistente.portas.mercado import ErroFonte, FonteNoticias, NovaNoticia


def _fonte(manipulador, resolvedor=None):
    cliente, rede = montar_cliente(manipulador, resolvedor)
    return FonteRSS(cliente), rede


def _xml(nome: str):
    corpo = ler_fixture(nome)
    return lambda r: httpx.Response(200, content=corpo)


def test_implementa_a_porta() -> None:
    fonte: FonteNoticias = _fonte(_xml("rss2.xml"))[0]
    assert fonte is not None


def test_rss2_so_titulo_link_e_data_utc() -> None:
    fonte, rede = _fonte(_xml("rss2.xml"))
    noticias = fonte.buscar_noticias("https://noticias.exemplo/feed.xml")
    assert noticias == [
        NovaNoticia(
            "Juros & câmbio em foco",
            "https://noticias.exemplo/a?utm_source=x",
            datetime(2026, 12, 3, 13, 0, tzinfo=UTC),
        ),
        NovaNoticia("Sem data", "https://noticias.exemplo/b", None),
        NovaNoticia("Data invalida", "https://noticias.exemplo/c", None),
    ]
    assert {f.name for f in fields(NovaNoticia)} == {"titulo", "link", "publicada_em"}
    assert [(str(r.url), r.headers["host"]) for r in rede.requisicoes] == [
        ("https://8.8.8.8/feed.xml", "noticias.exemplo")
    ]


def test_atom_prefere_link_alternate_e_converte_para_utc() -> None:
    fonte, _ = _fonte(_xml("atom.xml"))
    noticias = fonte.buscar_noticias("https://atom.exemplo/feed")
    assert noticias == [
        NovaNoticia(
            "Bolsa sobe", "https://atom.exemplo/1", datetime(2026, 12, 3, 11, 30, tzinfo=UTC)
        ),
        NovaNoticia("Dolar cai", "https://atom.exemplo/2", datetime(2026, 12, 2, 8, 0, tzinfo=UTC)),
    ]


def test_titulo_sem_html_nem_controle() -> None:
    assert texto_puro("<script>x</script><p>A&nbsp;<b>B</b>\x00\x07</p>") == "A B"
    assert len(texto_puro("a" * 1000)) == 300


@pytest.mark.parametrize(
    ("url", "codigo"),
    [
        ("http://noticias.exemplo/feed", "rede:esquema_nao_https"),
        ("https://127.0.0.1/feed", "rede:ip_bloqueado"),
        ("https://[::1]/feed", "rede:ip_bloqueado"),
    ],
)
def test_rss_rejeita_url_insegura(url, codigo) -> None:
    fonte, rede = _fonte(_xml("rss2.xml"))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias(url)
    assert erro.value.codigo == codigo
    assert rede.requisicoes == []


def test_rss_rejeita_redirecionamento_para_ip_privado() -> None:
    fonte, rede = _fonte(
        lambda r: httpx.Response(302, headers={"location": "https://192.168.0.1/"})
    )
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias("https://noticias.exemplo/feed")
    assert erro.value.codigo == "rede:ip_bloqueado"
    assert len(rede.requisicoes) == 1


def test_rss_rejeita_host_que_resolve_para_privado() -> None:
    fonte, rede = _fonte(_xml("rss2.xml"), resolvedor=lambda h, p: ["192.168.0.10"])
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias("https://intranet.exemplo/feed")
    assert erro.value.codigo == "rede:ip_bloqueado"
    assert rede.requisicoes == []


def test_rss_rejeita_resposta_de_3mb() -> None:
    corpo = b"<rss><channel>" + b" " * (3 * 1024 * 1024) + b"</channel></rss>"
    fonte, _ = _fonte(lambda r: httpx.Response(200, content=corpo))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias("https://noticias.exemplo/feed")
    assert erro.value.codigo == "rede:resposta_grande"


def test_rss_rejeita_entidade_externa() -> None:
    fonte, _ = _fonte(_xml("xxe.xml"))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias("https://noticias.exemplo/feed")
    assert erro.value.codigo == "rss:xml_proibido"


def test_rss_rejeita_bomba_de_entidades() -> None:
    bomba = (
        b'<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa">'
        b'<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><rss><channel><item>'
        b"<title>&b;</title><link>https://x.exemplo/</link></item></channel></rss>"
    )
    with pytest.raises(ErroFonte) as erro:
        ler_feed(bomba)
    assert erro.value.codigo == "rss:xml_proibido"


@pytest.mark.parametrize(
    ("corpo", "codigo"),
    [
        (b"nao e xml", "rss:xml_invalido"),
        (b"<html><body>oi</body></html>", "rss:formato"),
    ],
)
def test_conteudo_invalido(corpo, codigo) -> None:
    with pytest.raises(ErroFonte) as erro:
        ler_feed(corpo)
    assert erro.value.codigo == codigo


def test_status_http_vira_codigo() -> None:
    fonte, _ = _fonte(lambda r: httpx.Response(404, text="nao achou /caminho/interno"))
    with pytest.raises(ErroFonte) as erro:
        fonte.buscar_noticias("https://noticias.exemplo/feed")
    assert erro.value.codigo == "rss:http_404"
    assert re.fullmatch(r"[a-z0-9_:]{1,40}", str(erro.value))


def test_limite_de_itens() -> None:
    itens = b"".join(
        b"<item><title>t%d</title><link>https://x.exemplo/%d</link></item>" % (i, i)
        for i in range(150)
    )
    assert len(ler_feed(b"<rss><channel>" + itens + b"</channel></rss>")) == 100


def test_rss_1_rdf() -> None:
    corpo = (
        b'<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" '
        b'xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">'
        b"<item><title>R</title><link>https://r.exemplo/1</link>"
        b"<dc:date>2026-12-01T10:00:00-03:00</dc:date></item></rdf:RDF>"
    )
    assert ler_feed(corpo) == [
        NovaNoticia("R", "https://r.exemplo/1", datetime(2026, 12, 1, 13, 0, tzinfo=UTC))
    ]


def test_titulo_escapado_duas_vezes_nao_vira_html() -> None:
    corpo = (
        b"<rss><channel><item><title>&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt; "
        b"Juros &amp;amp; IPCA</title><link>https://x.exemplo/1</link></item></channel></rss>"
    )
    (noticia,) = ler_feed(corpo)
    assert "<" not in noticia.titulo and ">" not in noticia.titulo
    assert noticia.titulo == "scriptalert(1)/script Juros & IPCA"
