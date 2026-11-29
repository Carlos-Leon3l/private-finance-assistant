/**
 * Gera `src/nucleo/api/schema.d.ts` a partir de `openapi.json` (exportado pelo backend
 * com `backend/scripts/exportar_openapi.py`).
 *
 *   node scripts/gerar-api.mjs          # escreve o arquivo
 *   node scripts/gerar-api.mjs --check  # so compara; sai com 1 se estiver desatualizado
 *
 * Saida deterministica: LF, sem espaco no fim da linha, um "\n" final.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import openapiTS, { astToString } from "openapi-typescript";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRADA = join(RAIZ, "openapi.json");
const SAIDA = join(RAIZ, "src", "nucleo", "api", "schema.d.ts");
const CABECALHO =
  "/**\n * ARQUIVO GERADO por `npm run gerar:api` a partir de openapi.json. Nao edite a mao.\n */\n\n";

function normalizar(texto) {
  const linhas = texto
    .replaceAll("\r\n", "\n")
    .split("\n")
    .map((l) => l.trimEnd());
  return `${linhas.join("\n").trimEnd()}\n`;
}

async function gerar() {
  const documento = JSON.parse(readFileSync(ENTRADA, "utf8"));
  const ast = await openapiTS(documento, {
    alphabetize: true,
    exportType: false,
    defaultNonNullable: false,
  });
  return normalizar(CABECALHO + astToString(ast));
}

const verificar = process.argv.slice(2).includes("--check");
const novo = await gerar();

if (verificar) {
  let atual = "";
  try {
    atual = readFileSync(SAIDA, "utf8").replaceAll("\r\n", "\n");
  } catch {
    // arquivo ausente conta como desatualizado
  }
  if (atual !== novo) {
    process.stderr.write(
      "src/nucleo/api/schema.d.ts desatualizado em relacao a openapi.json: rode `npm run gerar:api`.\n",
    );
    process.exit(1);
  }
  process.stdout.write("schema.d.ts em dia com openapi.json.\n");
} else {
  writeFileSync(SAIDA, novo, "utf8");
  process.stdout.write("schema.d.ts gerado.\n");
}
