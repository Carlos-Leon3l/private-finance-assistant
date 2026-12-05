"""Configuracao da aplicacao lida apenas de variaveis de ambiente (RNF-07).

Todos os caminhos padrao sao relativos ao diretorio de trabalho; nenhum caminho
absoluto e embutido no codigo. O host padrao e `127.0.0.1` (apenas local).
`ASSISTENTE_FRONTEND_DIR` nao tem padrao: ausente -> a API nao serve o site.

IA: `ASSISTENTE_IA_CHAVE` (opcional) e a chave de API de um servico OpenAI-compativel
(ex.: IA de assinatura na nuvem); fica fora do `repr` e nunca e registrada em log.
`ASSISTENTE_IA_PREFILL=0` desliga o prefill `<think></think>` (especifico do Qwen local),
que servicos na nuvem podem rejeitar.

Senhas: `ASSISTENTE_ARGON2_TEMPO` e o `time_cost` do Argon2id (padrao 5, de 2 a 10;
calibrar com `scripts/calibrar_argon2.py`). Hashes antigos sao regravados no login.

Tailscale (RF-11): `ASSISTENTE_HOSTS_EXTRAS` lista nomes DNS extras aceitos no `Host` e no
`Origin` (ex.: `maquina.tail1234.ts.net`), separados por virgula. Cada item precisa ser um
hostname: sem IP, sem curinga, sem porta e sem esquema. Item invalido aborta a configuracao.

Valor invalido levanta `ErroConfig` (subclasse de `ValueError`) com um `codigo` fixo.
"""

import ipaddress
import os
import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from assistente.portas.fila import TAMANHO_MAXIMO_LOTE

PADRAO_DB_PATH = "exemplos/dev.db"
PADRAO_IA_URL = "http://127.0.0.1:1235/v1"
PADRAO_IA_MODELO = "qwen/qwen3.5-9b"
PADRAO_PERFIS_DIR = "exemplos/perfis_csv"
PADRAO_HOST = "127.0.0.1"
PADRAO_PORTA = 8000
PADRAO_IA_TIMEOUT = 180
PADRAO_IA_LOTE = 5
MAXIMO_IA_TIMEOUT = 3600
PADRAO_ARGON2_TEMPO = 5
MINIMO_ARGON2_TEMPO = 2
MAXIMO_ARGON2_TEMPO = 10
MAXIMO_HOSTS_EXTRAS = 16

_ROTULO_DNS = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.ASCII)


class ErroConfig(ValueError):
    """Configuracao invalida. `codigo` e fixo e seguro para log (sem o valor lido)."""

    def __init__(self, mensagem: str, codigo: str = "config_invalida") -> None:
        super().__init__(mensagem)
        self.codigo = codigo


@dataclass(frozen=True, slots=True)
class Config:
    db_path: Path
    ia_url: str
    ia_modelo: str
    perfis_dir: Path
    host: str
    porta: int
    segredo: str | None = field(default=None, repr=False)
    frontend_dir: Path | None = None
    ia_chave: str | None = field(default=None, repr=False)
    ia_prefill: bool = True
    ia_timeout: int = PADRAO_IA_TIMEOUT
    ia_lote: int = PADRAO_IA_LOTE
    argon2_tempo: int = PADRAO_ARGON2_TEMPO
    hosts_extras: tuple[str, ...] = ()


def _ler(env: Mapping[str, str], nome: str, padrao: str) -> str:
    valor = env.get(nome, "").strip()
    return valor or padrao


def _ler_inteiro(
    env: Mapping[str, str],
    nome: str,
    padrao: int,
    minimo: int,
    maximo: int,
    codigo: str = "config_invalida",
) -> int:
    bruto = env.get(nome, "").strip()
    if not bruto:
        return padrao
    try:
        valor = int(bruto)
    except ValueError:
        raise ErroConfig(f"{nome} deve ser um numero inteiro", codigo) from None
    if not minimo <= valor <= maximo:
        raise ErroConfig(f"{nome} deve estar entre {minimo} e {maximo}", codigo)
    return valor


_FALSOS = frozenset({"0", "false", "nao", "não", "off", "no"})


def _ler_bool(env: Mapping[str, str], nome: str, padrao: bool) -> bool:
    bruto = env.get(nome, "").strip().lower()
    if not bruto:
        return padrao
    return bruto not in _FALSOS


def _hostname_valido(nome: str) -> bool:
    """Nome DNS puro: rotulos `[a-z0-9-]` separados por ponto (sem IP, curinga, porta,
    esquema nem caminho). Um nome so de digitos e pontos e recusado (parece IP)."""
    if not nome or len(nome) > 253 or nome.endswith("."):
        return False
    try:
        ipaddress.ip_address(nome)
        return False
    except ValueError:
        pass
    rotulos = nome.split(".")
    if not all(_ROTULO_DNS.fullmatch(r) for r in rotulos):
        return False
    return not rotulos[-1].isdigit()


def _ler_hosts_extras(env: Mapping[str, str]) -> tuple[str, ...]:
    nome = "ASSISTENTE_HOSTS_EXTRAS"
    bruto = env.get(nome, "").strip()
    if not bruto:
        return ()
    itens = [i.strip().lower() for i in bruto.split(",")]
    itens = [i for i in itens if i]
    if len(itens) > MAXIMO_HOSTS_EXTRAS:
        raise ErroConfig(
            f"{nome} aceita no maximo {MAXIMO_HOSTS_EXTRAS} nomes", "hosts_extras_invalido"
        )
    for posicao, item in enumerate(itens, start=1):
        if not _hostname_valido(item):
            # Sem ecoar o valor: so a posicao do item e o formato esperado.
            raise ErroConfig(
                f"{nome}: o item {posicao} nao e um nome DNS valido (use so o nome, como"
                " maquina.tail1234.ts.net: sem esquema, porta, IP ou curinga)",
                "hosts_extras_invalido",
            )
    return tuple(dict.fromkeys(itens))


def carregar_config(env: Mapping[str, str] = os.environ) -> Config:
    """Monta a `Config` a partir de `env` (por padrao, `os.environ`).

    Variaveis ausentes ou vazias usam o padrao seguro. `ASSISTENTE_SEGREDO`
    `ASSISTENTE_FRONTEND_DIR` e `ASSISTENTE_IA_CHAVE` sao opcionais (None quando ausentes).
    """
    segredo = env.get("ASSISTENTE_SEGREDO", "").strip() or None
    frontend = env.get("ASSISTENTE_FRONTEND_DIR", "").strip()
    return Config(
        db_path=Path(_ler(env, "ASSISTENTE_DB_PATH", PADRAO_DB_PATH)),
        ia_url=_ler(env, "ASSISTENTE_IA_URL", PADRAO_IA_URL),
        ia_modelo=_ler(env, "ASSISTENTE_IA_MODELO", PADRAO_IA_MODELO),
        perfis_dir=Path(_ler(env, "ASSISTENTE_PERFIS_DIR", PADRAO_PERFIS_DIR)),
        host=_ler(env, "ASSISTENTE_HOST", PADRAO_HOST),
        porta=_ler_inteiro(env, "ASSISTENTE_PORTA", PADRAO_PORTA, 1, 65535),
        segredo=segredo,
        frontend_dir=Path(frontend) if frontend else None,
        ia_chave=env.get("ASSISTENTE_IA_CHAVE", "").strip() or None,
        ia_prefill=_ler_bool(env, "ASSISTENTE_IA_PREFILL", True),
        ia_timeout=_ler_inteiro(
            env, "ASSISTENTE_IA_TIMEOUT", PADRAO_IA_TIMEOUT, 1, MAXIMO_IA_TIMEOUT
        ),
        ia_lote=_ler_inteiro(env, "ASSISTENTE_IA_LOTE", PADRAO_IA_LOTE, 1, TAMANHO_MAXIMO_LOTE),
        argon2_tempo=_ler_inteiro(
            env,
            "ASSISTENTE_ARGON2_TEMPO",
            PADRAO_ARGON2_TEMPO,
            MINIMO_ARGON2_TEMPO,
            MAXIMO_ARGON2_TEMPO,
            codigo="argon2_tempo_invalido",
        ),
        hosts_extras=_ler_hosts_extras(env),
    )
