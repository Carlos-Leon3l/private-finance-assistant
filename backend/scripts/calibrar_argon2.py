"""Mede o custo do Argon2id nesta maquina (RF-04). Execucao manual; fora do pytest.

Imprime ms por hash (mediana de N rodadas) e avisa se ficar fora da meta de 250 a
750 ms. Usa uma senha aleatoria descartada; nada e gravado nem registrado.

Uso (a partir de `backend/`):
    .venv/Scripts/python scripts/calibrar_argon2.py
    .venv/Scripts/python scripts/calibrar_argon2.py --time-cost 4 --rodadas 7
"""

import argparse
import secrets
import statistics
import sys
import time
from pathlib import Path

RAIZ_BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ_BACKEND / "src"))

from assistente.adaptadores.seguranca.senhas import (  # noqa: E402
    MEMORY_COST,
    PARALLELISM,
    TIME_COST,
    GeradorSenhas,
)

META_MIN_MS = 250.0
META_MAX_MS = 750.0


def medir(time_cost: int, memory_cost: int, parallelism: int, rodadas: int) -> list[float]:
    gerador = GeradorSenhas(time_cost=time_cost, memory_cost=memory_cost, parallelism=parallelism)
    tempos: list[float] = []
    for _ in range(rodadas):
        senha = secrets.token_urlsafe(16)
        inicio = time.perf_counter()
        gerador.gerar_hash(senha)
        tempos.append((time.perf_counter() - inicio) * 1000)
    return tempos


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--time-cost", type=int, default=TIME_COST)
    parser.add_argument("--memory-cost", type=int, default=MEMORY_COST, help="KiB")
    parser.add_argument("--parallelism", type=int, default=PARALLELISM)
    parser.add_argument("--rodadas", type=int, default=5)
    args = parser.parse_args(argv)
    if args.rodadas < 1:
        parser.error("--rodadas deve ser >= 1")

    tempos = medir(args.time_cost, args.memory_cost, args.parallelism, args.rodadas)
    mediana = statistics.median(tempos)
    print(
        f"Argon2id m={args.memory_cost} t={args.time_cost} p={args.parallelism}: "
        f"mediana {mediana:.0f} ms/hash ({args.rodadas} rodadas; "
        f"min {min(tempos):.0f}, max {max(tempos):.0f})"
    )
    if not META_MIN_MS <= mediana <= META_MAX_MS:
        print(
            f"AVISO: fora da meta de {META_MIN_MS:.0f} a {META_MAX_MS:.0f} ms. "
            "Anote o resultado e considere ajustar o time_cost."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
