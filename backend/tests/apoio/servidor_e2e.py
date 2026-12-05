"""Servidor SO DE TESTE para o E2E e as capturas: API real + worker de coleta com rede ficticia.

    python tests/apoio/servidor_e2e.py   (iniciado pelo `playwright.config.ts`)

Fica em `tests/` (fora do pacote `assistente`): nao e instalado, nao tem flag nem variavel
de ambiente que o ligue no app. Ainda assim, recusa rodar se o banco nao estiver na pasta
temporaria do sistema ou se o host nao for o loopback (nunca abre o banco do usuario).

1. Cadastra o feed ficticio e faz uma coleta inicial (BCB, Yahoo e RSS ficticios, via
   `mercado_ficticio.RedeFicticia`: `httpx.MockTransport`, nenhuma requisicao sai do PC).
2. Liga uma thread que processa SO tarefas `coletar_mercado` (o "Atualizar agora" da tela);
   a classificacao continua sem worker, como no E2E de sempre.
3. Sobe a API (`assistente.api.main`) na porta da `Config`.
O resumo do dia e o deterministico (sem IA).
"""

import logging
import sys
import tempfile
import threading
from pathlib import Path

from mercado_ficticio import FEED_FICTICIO, RedeFicticia

from assistente import api
from assistente.adaptadores.sqlite.repositorios import BancoSqlite, abrir_banco_da_config
from assistente.aplicacao.briefing import gancho_briefing
from assistente.aplicacao.coletar_mercado import FontesMercado, processar_tarefa_coleta
from assistente.config import Config, carregar_config
from assistente.portas.fila import TIPO_COLETAR_MERCADO

_log = logging.getLogger("assistente.e2e")

INTERVALO_S = 0.3
HOSTS_LOCAIS = frozenset({"127.0.0.1", "::1", "localhost"})


def exigir_ambiente_de_teste(config: Config) -> None:
    temporaria = Path(tempfile.gettempdir()).resolve()
    banco = config.db_path.resolve()
    if not banco.is_relative_to(temporaria):
        raise SystemExit("servidor_e2e: o banco precisa ficar na pasta temporaria do sistema")
    if config.host not in HOSTS_LOCAIS:
        raise SystemExit("servidor_e2e: so escuta no loopback")


def coletar_pendentes(banco: BancoSqlite, fontes: FontesMercado) -> int:
    """Processa as tarefas `coletar_mercado` disponiveis agora; devolve quantas."""
    feitas = 0
    while (tarefa := banco.fila.reivindicar(tipo=TIPO_COLETAR_MERCADO)) is not None:
        processar_tarefa_coleta(
            banco.fila,
            banco.mercado,
            tarefa,
            fontes,
            apos_coleta=gancho_briefing(banco.mercado, None),
        )
        feitas += 1
    return feitas


def preparar(config: Config, fontes: FontesMercado) -> None:
    banco = abrir_banco_da_config(config)
    try:
        if not banco.mercado.listar_fontes():
            banco.mercado.adicionar_fonte("Notícias fictícias", FEED_FICTICIO)
        if banco.mercado.ultimo_sucesso() is None:
            banco.fila.enfileirar_tarefa(TIPO_COLETAR_MERCADO)
            coletar_pendentes(banco, fontes)
    finally:
        banco.fechar()


def laco_coleta(config: Config, fontes: FontesMercado, parar: threading.Event) -> None:
    banco = abrir_banco_da_config(config)  # conexao propria desta thread
    try:
        while not parar.is_set():
            try:
                coletar_pendentes(banco, fontes)
            except Exception as erro:  # o E2E acusa pela tela; o laco segue
                _log.error("e2e: coleta falhou classe=%s", type(erro).__name__)
            parar.wait(INTERVALO_S)
    finally:
        banco.fechar()


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config = carregar_config()
    exigir_ambiente_de_teste(config)
    rede = RedeFicticia()
    fontes = rede.fontes()
    preparar(config, fontes)
    parar = threading.Event()
    thread = threading.Thread(
        target=laco_coleta, args=(config, fontes, parar), name="coleta-e2e", daemon=True
    )
    thread.start()
    try:
        return api.main()
    finally:
        parar.set()
        thread.join(timeout=5)


if __name__ == "__main__":
    sys.exit(main())
