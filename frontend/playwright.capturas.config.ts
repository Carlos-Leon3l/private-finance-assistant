/**
 * Capturas de tela do README (extratos 100% ficticios, banco temporario, porta 8031).
 * NAO faz parte do `npm run e2e`. Rode:
 *   npm run build && npx playwright test -c playwright.capturas.config.ts
 * Gera os PNGs em `../.github/assets/`.
 */
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const RAIZ_FRONTEND = dirname(fileURLToPath(import.meta.url));
const PASTA_BACKEND = resolve(RAIZ_FRONTEND, "../backend");
const PORTA = 8031;
const ORIGEM = `http://127.0.0.1:${PORTA}`;

const PYTHON_WIN = join(PASTA_BACKEND, ".venv", "Scripts", "python.exe");
const PYTHON_POSIX = join(PASTA_BACKEND, ".venv", "bin", "python");
const EXECUTAVEL_PYTHON = existsSync(PYTHON_WIN)
  ? `"${PYTHON_WIN}"`
  : existsSync(PYTHON_POSIX)
    ? `"${PYTHON_POSIX}"`
    : "python";

const PASTA_TEMP = mkdtempSync(join(tmpdir(), "assistente-capturas-"));

export default defineConfig({
  testDir: "./capturas",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: "list",
  // bypassCSP: so para injetar o CSS "sem animacao" no quadro final da captura.
  use: { baseURL: ORIGEM, bypassCSP: true, ...devices["Desktop Chrome"] },
  projects: [{ name: "capturas" }],
  webServer: {
    // API real + coleta de mercado com rede FICTICIA (so de teste; ver o docstring do script).
    command: `${EXECUTAVEL_PYTHON} tests/apoio/servidor_e2e.py`,
    cwd: PASTA_BACKEND,
    url: `${ORIGEM}/api/v1/saude`,
    reuseExistingServer: false,
    timeout: 20_000,
    env: {
      PYTHONPATH: join(PASTA_BACKEND, "src"),
      ASSISTENTE_HOST: "127.0.0.1",
      ASSISTENTE_PORTA: String(PORTA),
      ASSISTENTE_DB_PATH: join(PASTA_TEMP, "capturas.db"),
      ASSISTENTE_FRONTEND_DIR: join(RAIZ_FRONTEND, "dist"),
      ASSISTENTE_PERFIS_DIR: join(PASTA_BACKEND, "exemplos", "perfis_csv"),
      ASSISTENTE_IA_URL: "http://127.0.0.1:9/v1",
    },
  },
});
