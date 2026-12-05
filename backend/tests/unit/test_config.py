import re
from pathlib import Path

import pytest

import assistente
from assistente.config import ErroConfig, carregar_config


def test_padroes_seguros():
    c = carregar_config({})
    assert c.db_path == Path("exemplos/dev.db")
    assert c.ia_url == "http://127.0.0.1:1235/v1"
    assert c.ia_modelo == "qwen/qwen3.5-9b"
    assert c.perfis_dir == Path("exemplos/perfis_csv")
    assert c.host == "127.0.0.1"
    assert c.porta == 8000
    assert c.segredo is None
    assert c.frontend_dir is None  # sem padrao: a API nao serve o site
    assert c.ia_chave is None
    assert c.ia_prefill is True
    assert c.ia_timeout == 180
    assert c.ia_lote == 5
    assert c.argon2_tempo == 5
    assert not c.db_path.is_absolute() and not c.perfis_dir.is_absolute()


def test_le_variaveis_de_ambiente():
    env = {
        "ASSISTENTE_DB_PATH": "var/app.db",
        "ASSISTENTE_IA_URL": "http://ia:1234/v1",
        "ASSISTENTE_IA_MODELO": "outro/modelo",
        "ASSISTENTE_PERFIS_DIR": "perfis",
        "ASSISTENTE_HOST": "0.0.0.0",
        "ASSISTENTE_PORTA": "9000",
        "ASSISTENTE_SEGREDO": "s3gredo-falso",
        "ASSISTENTE_FRONTEND_DIR": "frontend/dist",
    }
    c = carregar_config(env)
    assert c.db_path == Path("var/app.db")
    assert (c.ia_url, c.ia_modelo, c.host, c.porta) == (
        "http://ia:1234/v1",
        "outro/modelo",
        "0.0.0.0",
        9000,
    )
    assert c.perfis_dir == Path("perfis")
    assert c.segredo == "s3gredo-falso"
    assert c.frontend_dir == Path("frontend/dist")


def test_vazias_usam_padrao():
    c = carregar_config(
        {
            "ASSISTENTE_PORTA": " ",
            "ASSISTENTE_SEGREDO": "",
            "ASSISTENTE_HOST": "",
            "ASSISTENTE_FRONTEND_DIR": "  ",
        }
    )
    assert (c.porta, c.segredo, c.host, c.frontend_dir) == (8000, None, "127.0.0.1", None)


def test_segredo_fora_do_repr():
    c = carregar_config({"ASSISTENTE_SEGREDO": "nao-mostrar"})
    assert "nao-mostrar" not in repr(c)


@pytest.mark.parametrize("porta", ["abc", "0", "70000", "-1"])
def test_porta_invalida(porta):
    with pytest.raises(ValueError):
        carregar_config({"ASSISTENTE_PORTA": porta})


def test_sem_caminhos_absolutos_em_src():
    raiz = Path(assistente.__file__).parent
    padrao = re.compile(r"""["'](?:[A-Za-z]:[\\/]|/(?:home|Users|usr|var|etc|mnt|opt|tmp)/)""")
    achados = [
        f"{arq.relative_to(raiz)}:{n}"
        for arq in raiz.rglob("*.py")
        for n, linha in enumerate(arq.read_text(encoding="utf-8").splitlines(), start=1)
        if padrao.search(linha)
    ]
    assert achados == []


def test_chave_da_ia_opcional_e_fora_do_repr():
    c = carregar_config({"ASSISTENTE_IA_CHAVE": "  sk-falsa-nao-mostrar  "})
    assert c.ia_chave == "sk-falsa-nao-mostrar"
    assert "sk-falsa-nao-mostrar" not in repr(c)
    assert carregar_config({"ASSISTENTE_IA_CHAVE": "  "}).ia_chave is None


@pytest.mark.parametrize(
    ("bruto", "esperado"),
    [("0", False), ("false", False), ("nao", False), ("1", True), ("sim", True), ("", True)],
)
def test_prefill_da_ia(bruto, esperado):
    assert carregar_config({"ASSISTENTE_IA_PREFILL": bruto}).ia_prefill is esperado


def test_timeout_e_lote_da_ia():
    c = carregar_config({"ASSISTENTE_IA_TIMEOUT": "240", "ASSISTENTE_IA_LOTE": "4"})
    assert (c.ia_timeout, c.ia_lote) == (240, 4)


@pytest.mark.parametrize("timeout", ["abc", "0", "-5", "3601"])
def test_timeout_invalido(timeout):
    with pytest.raises(ValueError):
        carregar_config({"ASSISTENTE_IA_TIMEOUT": timeout})


@pytest.mark.parametrize("lote", ["abc", "0", "-1", "11"])
def test_lote_invalido(lote):
    with pytest.raises(ValueError):
        carregar_config({"ASSISTENTE_IA_LOTE": lote})


def test_tempo_do_argon2():
    assert carregar_config({"ASSISTENTE_ARGON2_TEMPO": "2"}).argon2_tempo == 2
    assert carregar_config({"ASSISTENTE_ARGON2_TEMPO": " 10 "}).argon2_tempo == 10
    assert carregar_config({"ASSISTENTE_ARGON2_TEMPO": ""}).argon2_tempo == 5


@pytest.mark.parametrize("tempo", ["abc", "1", "0", "-3", "11", "3.5"])
def test_tempo_do_argon2_invalido(tempo):
    with pytest.raises(ErroConfig) as exc:
        carregar_config({"ASSISTENTE_ARGON2_TEMPO": tempo})
    assert exc.value.codigo == "argon2_tempo_invalido"
    assert isinstance(exc.value, ValueError)


def test_erro_de_config_generico_tem_codigo():
    with pytest.raises(ErroConfig) as exc:
        carregar_config({"ASSISTENTE_PORTA": "0"})
    assert exc.value.codigo == "config_invalida"


# ----------------------------------------------------- ASSISTENTE_HOSTS_EXTRAS (RF-11)


def test_hosts_extras_padrao_vazio():
    assert carregar_config({}).hosts_extras == ()


def test_hosts_extras_tailscale_aceito_e_normalizado():
    c = carregar_config(
        {"ASSISTENTE_HOSTS_EXTRAS": " Maquina.Tail1234.ts.net , outra.tail1234.ts.net,,"}
    )
    assert c.hosts_extras == ("maquina.tail1234.ts.net", "outra.tail1234.ts.net")


@pytest.mark.parametrize(
    "valor",
    [
        "*.ts.net",
        "1.2.3.4",
        "https://x",
        "maquina.ts.net:443",
        "::1",
        "[::1]",
        "maquina.ts.net/caminho",
        "-maquina.ts.net",
        "maquina..ts.net",
        "maquina.ts.net.",
        "10.0.0.300",
        "a" * 64 + ".ts.net",
        "bom.ts.net, *",
    ],
)
def test_hosts_extras_invalidos_abortam(valor):
    with pytest.raises(ErroConfig) as erro:
        carregar_config({"ASSISTENTE_HOSTS_EXTRAS": valor})
    assert erro.value.codigo == "hosts_extras_invalido"
    assert "ASSISTENTE_HOSTS_EXTRAS" in str(erro.value)
