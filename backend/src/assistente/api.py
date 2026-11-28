"""Servidor HTTP: `python -m assistente.api`.

Host e porta vem da `Config` (padrao `127.0.0.1:8000`). O access log do uvicorn e o
cabecalho `Server` ficam desligados (RNF-01): o log de acesso e o do middleware proprio,
sem query string nem dados da requisicao.
"""

import logging
import sys

import uvicorn

from assistente.adaptadores.api import criar_app
from assistente.config import carregar_config

__all__ = ["main"]


def main() -> int:
    if not logging.getLogger().handlers:
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    config = carregar_config()
    app = criar_app(config)
    uvicorn.run(
        app,
        host=config.host,
        port=config.porta,
        access_log=False,
        server_header=False,
        log_config=None,  # usa o logging acima; sem o formato de acesso padrao
        proxy_headers=False,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
