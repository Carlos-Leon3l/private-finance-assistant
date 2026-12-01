"""Configuracao da aplicacao lida apenas de variaveis de ambiente (RNF-07).

Todos os caminhos padrao sao relativos ao diretorio de trabalho; nenhum caminho
absoluto e embutido no codigo. O host padrao e `127.0.0.1` (apenas local).
`ASSISTENTE_FRONTEND_DIR` nao tem padrao: ausente -> a API nao serve o site.

IA: `ASSISTENTE_IA_CHAVE` (opcional) e a chave de API de um servico OpenAI-compativel
(ex.: IA de assinatura na nuvem); fica fora do `repr` e nunca e registrada em log.
`ASSISTENTE_IA_PREFILL=0` desliga o prefill `<think></think>` (especifico do Qwen local),
que servicos na nuvem podem rejeitar.
"""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

PADRAO_DB_PATH = "exemplos/dev.db"
PADRAO_IA_URL = "http://localhost:1235/v1"
PADRAO_IA_MODELO = "qwen/qwen3.5-9b"
PADRAO_PERFIS_DIR = "exemplos/perfis_csv"
PADRAO_HOST = "127.0.0.1"
PADRAO_PORTA = 8000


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


def _ler(env: Mapping[str, str], nome: str, padrao: str) -> str:
    valor = env.get(nome, "").strip()
    return valor or padrao


def _ler_porta(env: Mapping[str, str]) -> int:
    bruto = env.get("ASSISTENTE_PORTA", "").strip()
    if not bruto:
        return PADRAO_PORTA
    try:
        porta = int(bruto)
    except ValueError:
        raise ValueError("ASSISTENTE_PORTA deve ser um numero inteiro") from None
    if not 1 <= porta <= 65535:
        raise ValueError("ASSISTENTE_PORTA deve estar entre 1 e 65535")
    return porta


_FALSOS = frozenset({"0", "false", "nao", "não", "off", "no"})


def _ler_bool(env: Mapping[str, str], nome: str, padrao: bool) -> bool:
    bruto = env.get(nome, "").strip().lower()
    if not bruto:
        return padrao
    return bruto not in _FALSOS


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
        porta=_ler_porta(env),
        segredo=segredo,
        frontend_dir=Path(frontend) if frontend else None,
        ia_chave=env.get("ASSISTENTE_IA_CHAVE", "").strip() or None,
        ia_prefill=_ler_bool(env, "ASSISTENTE_IA_PREFILL", True),
    )
