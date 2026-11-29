"""Exporta o contrato OpenAPI da API para o frontend, sem subir servidor nem abrir banco.

O JSON e deterministico (chaves ordenadas, indentacao 2, `\\n` no fim) para que o
`git diff` mostre so mudancas reais de contrato.

Uso (a partir de `backend/`):
    .venv/Scripts/python scripts/exportar_openapi.py               # grava ../frontend/openapi.json
    .venv/Scripts/python scripts/exportar_openapi.py --saida x.json
    .venv/Scripts/python scripts/exportar_openapi.py --verificar   # exit 1 se desatualizado
"""

import argparse
import json
import sys
from pathlib import Path

RAIZ_BACKEND = Path(__file__).resolve().parent.parent
SAIDA_PADRAO = RAIZ_BACKEND.parent / "frontend" / "openapi.json"

sys.path.insert(0, str(RAIZ_BACKEND / "src"))

from assistente.adaptadores.api import criar_app  # noqa: E402
from assistente.adaptadores.ia import ClassificadorFalso  # noqa: E402
from assistente.config import carregar_config  # noqa: E402


def _sem_banco():
    raise RuntimeError("exportar_openapi nao abre banco")


def gerar_openapi() -> str:
    """Texto JSON do OpenAPI de `criar_app` com a configuracao padrao (sem env)."""
    app = criar_app(carregar_config({}), repo_factory=_sem_banco, ia=ClassificadorFalso())
    return json.dumps(app.openapi(), sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--saida", type=Path, default=SAIDA_PADRAO, help="arquivo de saida")
    parser.add_argument(
        "--verificar", action="store_true", help="nao grava; exit 1 se o arquivo diferir"
    )
    args = parser.parse_args(argv)

    texto = gerar_openapi()
    if args.verificar:
        try:
            atual = args.saida.read_text(encoding="utf-8").replace("\r\n", "\n")
        except OSError:
            atual = None
        if atual != texto:
            print(f"OpenAPI desatualizado: rode scripts/exportar_openapi.py ({args.saida.name})")
            return 1
        print("OpenAPI em dia.")
        return 0

    args.saida.parent.mkdir(parents=True, exist_ok=True)
    args.saida.write_text(texto, encoding="utf-8", newline="\n")
    print(f"OpenAPI gravado em {args.saida.name}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
