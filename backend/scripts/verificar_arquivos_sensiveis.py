"""Bloqueia o commit de arquivos com dados financeiros ou segredos.

Usado pelo pre-commit: recebe a lista de arquivos do commit como argumentos
e falha se algum deles for sensivel. Extratos de exemplo (falsos) devem ficar
em `backend/exemplos/` (OFX falsos so sao aceitos nessa pasta).
"""

import posixpath
import re
import sys

# Unica excecao: OFX 100% falsos em backend/exemplos/ (gerados por gerar_exemplos.py).
PASTA_EXEMPLOS = "backend/exemplos/"
REGRA_OFX = "extrato bancario (OFX/QFX)"

REGRAS = [
    (re.compile(r"(^|/)dados/", re.IGNORECASE), "pasta de dados reais"),
    (re.compile(r"\.(ofx|qfx)$", re.IGNORECASE), REGRA_OFX),
    (
        re.compile(r"\.(db|sqlite|sqlite3)(-wal|-shm)?$", re.IGNORECASE),
        "banco de dados local",
    ),
    (re.compile(r"(^|/)\.env(\..+)?$", re.IGNORECASE), "arquivo de segredos (.env)"),
    (re.compile(r"\.(pem|key|p12|pfx)$", re.IGNORECASE), "chave ou certificado"),
    (re.compile(r"\.segredo$", re.IGNORECASE), "segredo local"),
    (re.compile(r"(^|/)rodar_real\.bat$", re.IGNORECASE), "script de execucao real"),
]


def main(arquivos: list[str]) -> int:
    bloqueados = []
    for caminho in arquivos:
        normalizado = posixpath.normpath(caminho.replace("\\", "/"))
        for padrao, motivo in REGRAS:
            if (
                motivo == REGRA_OFX
                and normalizado.startswith(PASTA_EXEMPLOS)
                and normalizado.lower().endswith(".ofx")
            ):
                continue
            if padrao.search(normalizado):
                bloqueados.append((caminho, motivo))
                break
    for caminho, motivo in bloqueados:
        print(f"  BLOQUEADO: {caminho} ({motivo} nao pode ir para o Git)")
    if bloqueados:
        print("\nRemova do commit com: git restore --staged <arquivo>")
    return 1 if bloqueados else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
