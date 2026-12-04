import socket

import httpx
import pytest
from apoio_mercado import RedeReal, resolvedor_publico

from assistente.adaptadores.mercado.rede_segura import (
    USER_AGENT,
    ClienteSeguro,
    ip_publico,
)
from assistente.portas.mercado import ErroFonte


def test_guarda_bloqueia_socket_real() -> None:
    with pytest.raises(RedeReal):
        socket.create_connection(("exemplo.invalid", 443))
    with pytest.raises(RedeReal):
        socket.getaddrinfo("exemplo.invalid", 443)
    s = socket.socket()
    try:
        with pytest.raises(RedeReal):
            s.connect(("203.0.113.1", 443))
    finally:
        s.close()


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "0.0.0.0",
        "100.64.0.1",
        "224.0.0.1",
        "240.0.0.1",
        "::1",
        "::",
        "fe80::1",
        "fc00::1",
        "::ffff:127.0.0.1",
        "::ffff:10.0.0.1",
        "2002:7f00:1::",
        "64:ff9b::7f00:1",
        "64:ff9b::a00:1",
        "64:ff9b::c0a8:101",
        "64:ff9b:1::808:808",
        "lixo",
    ],
)
def test_ip_nao_publico_rejeitado(ip: str) -> None:
    assert not ip_publico(ip)


@pytest.mark.parametrize("ip", ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "64:ff9b::808:808"])
def test_ip_publico_aceito(ip: str) -> None:
    assert ip_publico(ip)


def _ok(_: httpx.Request) -> httpx.Response:
    return httpx.Response(200, content=b"ok")


@pytest.mark.parametrize(
    ("url", "codigo"),
    [
        ("http://noticias.exemplo/feed", "rede:esquema_nao_https"),
        ("ftp://noticias.exemplo/feed", "rede:esquema_nao_https"),
        ("https://127.0.0.1/feed", "rede:ip_bloqueado"),
        ("https://[::1]/feed", "rede:ip_bloqueado"),
        ("https://[::ffff:192.168.0.1]/feed", "rede:ip_bloqueado"),
        ("https://169.254.169.254/latest", "rede:ip_bloqueado"),
        ("https://usuario:senha@noticias.exemplo/", "rede:credenciais_na_url"),
        ("https://noticias.exemplo:8443/", "rede:porta_bloqueada"),
        ("", "rede:url_invalida"),
        ("https://" + "a" * 2100, "rede:url_invalida"),
    ],
)
def test_url_rejeitada_sem_requisicao(montar, url: str, codigo: str) -> None:
    cliente, rede = montar(_ok)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter(url)
    assert erro.value.codigo == codigo
    assert rede.requisicoes == []


def test_host_que_resolve_para_ip_privado(montar) -> None:
    cliente, rede = montar(_ok, resolvedor=lambda h, p: ["8.8.8.8", "10.1.2.3"])
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://interno.exemplo/feed")
    assert erro.value.codigo == "rede:ip_bloqueado"
    assert rede.requisicoes == []


def test_falha_de_dns_vira_codigo(montar) -> None:
    def falha(_h: str, _p: int) -> list[str]:
        raise OSError("detalhe interno que nao pode vazar")

    cliente, _ = montar(_ok, resolvedor=falha)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://nao-existe.exemplo/")
    assert erro.value.codigo == "rede:dns"
    assert "detalhe" not in str(erro.value)


def test_user_agent_generico_sem_cookie(montar) -> None:
    def responder(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"ok", headers={"set-cookie": "rastreio=abc; Path=/"})

    cliente, rede = montar(responder)
    cliente.obter("https://a.exemplo/1")
    cliente.obter("https://a.exemplo/2")
    for req in rede.requisicoes:
        assert req.headers["user-agent"] == USER_AGENT
        assert "cookie" not in req.headers
        assert "authorization" not in req.headers


def test_redirecionamento_revalidado_para_ip_privado(montar) -> None:
    def responder(req: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "https://127.0.0.1/admin"})

    cliente, rede = montar(responder)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/feed")
    assert erro.value.codigo == "rede:ip_bloqueado"
    assert len(rede.requisicoes) == 1


def test_redirecionamento_para_http_rejeitado(montar) -> None:
    cliente, _ = montar(lambda r: httpx.Response(301, headers={"location": "http://a.exemplo/"}))
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/feed")
    assert erro.value.codigo == "rede:esquema_nao_https"


def test_redirecionamento_relativo_e_seguido(montar) -> None:
    def responder(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/velho":
            return httpx.Response(301, headers={"location": "/novo"})
        return httpx.Response(200, content=b"final")

    cliente, rede = montar(responder)
    resposta = cliente.obter("https://a.exemplo/velho")
    assert resposta.corpo == b"final"
    assert resposta.url == "https://a.exemplo/novo"
    assert len(rede.requisicoes) == 2


def test_no_maximo_3_redirecionamentos(montar) -> None:
    def responder(req: httpx.Request) -> httpx.Response:
        n = int(req.url.path.strip("/") or 0)
        if n < 10:
            return httpx.Response(302, headers={"location": f"/{n + 1}"})
        return httpx.Response(200)

    cliente, rede = montar(responder)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/0")
    assert erro.value.codigo == "rede:redirecionamentos"
    assert len(rede.requisicoes) == 4

    rede.requisicoes.clear()

    def tres(req: httpx.Request) -> httpx.Response:
        n = int(req.url.path.strip("/") or 0)
        return (
            httpx.Response(302, headers={"location": f"/{n + 1}"}) if n < 3 else httpx.Response(200)
        )

    cliente3, rede3 = montar(tres)
    assert cliente3.obter("https://a.exemplo/0").status == 200
    assert len(rede3.requisicoes) == 4


def test_resposta_de_3mb_rejeitada_em_streaming(montar) -> None:
    def gerar():
        for _ in range(3 * 1024):
            yield b"x" * 1024

    cliente, _ = montar(lambda r: httpx.Response(200, content=gerar()))
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/grande")
    assert erro.value.codigo == "rede:resposta_grande"


def test_content_length_declarado_grande_rejeitado(montar) -> None:
    cliente, _ = montar(
        lambda r: httpx.Response(200, content=b"x", headers={"content-length": str(3 * 1024**2)})
    )
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/grande")
    assert erro.value.codigo == "rede:resposta_grande"


def test_resposta_ate_o_limite_aceita(montar) -> None:
    corpo = b"y" * (2 * 1024 * 1024)
    cliente, _ = montar(lambda r: httpx.Response(200, content=corpo))
    assert cliente.obter("https://a.exemplo/limite").corpo == corpo


def test_timeout_vira_codigo(montar) -> None:
    def lento(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("detalhe interno", request=req)

    cliente, _ = montar(lento)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/")
    assert erro.value.codigo == "rede:timeout"


class Relogio:
    def __init__(self) -> None:
        self.agora = 0.0

    def __call__(self) -> float:
        return self.agora


def _cliente_com_relogio(manipulador, relogio: Relogio) -> tuple[ClienteSeguro, list]:
    pedidos: list[httpx.Request] = []

    def registrar(req: httpx.Request) -> httpx.Response:
        pedidos.append(req)
        return manipulador(req)

    cliente = ClienteSeguro(
        httpx.Client(transport=httpx.MockTransport(registrar)),
        resolvedor=resolvedor_publico,
        relogio=relogio,
    )
    return cliente, pedidos


def test_prazo_total_cobre_todos_os_saltos() -> None:
    relogio = Relogio()

    def lento_e_redirecionando(req: httpx.Request) -> httpx.Response:
        relogio.agora += 4.0  # conexao + cabecalhos de cada salto
        n = int(req.url.path.strip("/"))
        return httpx.Response(302, headers={"location": f"/{n + 1}"})

    cliente, pedidos = _cliente_com_relogio(lento_e_redirecionando, relogio)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/0")
    assert erro.value.codigo == "rede:timeout"
    # Cada salto recebe so o tempo que resta do prazo de 10 s.
    assert [p.extensions["timeout"]["connect"] for p in pedidos] == [10.0, 6.0, 2.0]
    assert [p.extensions["timeout"]["read"] for p in pedidos] == [10.0, 6.0, 2.0]


def test_prazo_esgotado_antes_do_proximo_salto_nao_conecta() -> None:
    relogio = Relogio()

    def redireciona(req: httpx.Request) -> httpx.Response:
        relogio.agora = 10.0
        return httpx.Response(302, headers={"location": "/outro"})

    cliente, pedidos = _cliente_com_relogio(redireciona, relogio)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/")
    assert erro.value.codigo == "rede:timeout"
    assert len(pedidos) == 1


def test_leitura_lenta_do_corpo_estoura_prazo_total() -> None:
    relogio = Relogio()

    def gerar():
        yield b"a"
        relogio.agora = 11.0
        yield b"b"

    cliente, _ = _cliente_com_relogio(lambda r: httpx.Response(200, content=gerar()), relogio)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/")
    assert erro.value.codigo == "rede:timeout"


def test_conecta_no_ip_validado_com_host_e_sni(montar) -> None:
    resolucoes: list[str] = []

    def resolvedor(host: str, _porta: int) -> list[str]:
        resolucoes.append(host)
        return ["8.8.4.4"] if host == "a.exemplo" else ["2606:4700:4700::1111"]

    def responder(req: httpx.Request) -> httpx.Response:
        if req.headers["host"] == "a.exemplo":
            return httpx.Response(302, headers={"location": "https://b.exemplo/fim?x=1"})
        return httpx.Response(200, content=b"ok")

    cliente, rede = montar(responder, resolvedor=resolvedor)
    resposta = cliente.obter("https://a.exemplo/inicio")
    assert resposta.url == "https://b.exemplo/fim?x=1"
    assert resolucoes == ["a.exemplo", "b.exemplo"]
    esperado = [
        ("https://8.8.4.4/inicio", "a.exemplo"),
        ("https://[2606:4700:4700::1111]/fim?x=1", "b.exemplo"),
    ]
    assert [(str(r.url), r.headers["host"]) for r in rede.requisicoes] == esperado
    assert [r.extensions["sni_hostname"] for r in rede.requisicoes] == ["a.exemplo", "b.exemplo"]


def test_falha_de_conexao_vira_codigo(montar) -> None:
    def cair(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("10.0.0.5 recusou: segredo", request=req)

    cliente, _ = montar(cair)
    with pytest.raises(ErroFonte) as erro:
        cliente.obter("https://a.exemplo/")
    assert erro.value.codigo == "rede:falha"
    assert "segredo" not in str(erro.value)


def test_cliente_proprio_sem_proxy_e_sem_redirecionar() -> None:
    with ClienteSeguro(resolvedor=resolvedor_publico) as cliente:
        interno = cliente._cliente
        assert interno.follow_redirects is False
        assert interno.trust_env is False
