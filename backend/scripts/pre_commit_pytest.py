"""Roda o pytest do backend a partir de `backend/` (o pre-commit executa na raiz do repo)."""

import os
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent

if __name__ == "__main__":
    os.chdir(BACKEND)
    sys.exit(subprocess.call([sys.executable, "-m", "pytest", "-q", *sys.argv[1:]]))
