"""Bloqueia o commit de arquivos com dados financeiros ou segredos.

Usado pelo pre-commit: recebe a lista de arquivos do commit como argumentos
e falha se algum deles for sensivel. Extratos de exemplo (falsos) devem ficar
em `backend/exemplos/`: so nessa pasta extratos e planilhas (OFX, CSV, Excel, PDF...)
sao aceitos.
"""

import posixpath
import re
import sys

# Unica excecao: extratos 100% falsos em backend/exemplos/ (gerados por gerar_exemplos.py).
PASTA_EXEMPLOS = "backend/exemplos/"
REGRA_EXTRATO = "extrato ou planilha bancaria (OFX/QFX/CSV/TSV/Excel/ODS/PDF)"

REGRAS = [
    (re.compile(r"(^|/)dados/", re.IGNORECASE), "pasta de dados reais"),
    (
        re.compile(r"\.(ofx|qfx|csv|tsv|xls|xlsx|xlsm|ods|pdf)$", re.IGNORECASE),
        REGRA_EXTRATO,
    ),
    (
        re.compile(r"\.(db|sqlite|sqlite3)(-wal|-shm)?$", re.IGNORECASE),
        "banco de dados local",
    ),
    # Copias de seguranca automaticas das migracoes (`<db>.antes-NNNN.bak`, Fase 3a).
    (re.compile(r"\.bak(\.tmp)?$", re.IGNORECASE), "copia de seguranca do banco (.bak)"),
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
            if motivo == REGRA_EXTRATO and normalizado.startswith(PASTA_EXEMPLOS):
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
