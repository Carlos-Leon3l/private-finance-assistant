/**
 * Plugin de build do PWA (RF-08) e das checagens de privacidade do pacote (RNF-01).
 *
 * Por que um SW proprio (pwa/sw.js, ~2 KB) e nao `vite-plugin-pwa`/Workbox: a regra aqui e
 * pequena e precisa ser auditavel (so o shell estatico, `/api` nunca), e um SW de ~80 linhas
 * sem dependencias e mais facil de provar por teste do que a config gerada do Workbox, alem
 * de nao trazer dezenas de pacotes de build para o projeto.
 *
 * Depois que o Vite escreve `dist/`, este plugin:
 * 1. lista o shell estatico (tudo em `dist/`, menos `sw.js` e `.map`) e recusa qualquer
 *    caminho reservado da API;
 * 2. grava `dist/sw.js` a partir do modelo, com a versao = hash do conteudo do shell
 *    (mudou um byte, muda o SW e o navegador instala a versao nova);
 * 3. procura `http(s)://` em todos os arquivos de texto do `dist/` e falha o build se
 *    aparecer URL fora da lista permitida (sem analytics, CDN ou fontes remotas);
 * 4. soma o `sw.js` ao orcamento de JS da 1a visita.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import type { Plugin } from "vite";

export const MODELO_SW = join(dirname(fileURLToPath(import.meta.url)), "sw.js");

/** Prefixos que sao da API (mesma regra do backend, rotas/frontend.py). */
export const PREFIXOS_RESERVADOS = ["/api", "/docs", "/redoc", "/openapi.json"] as const;

export function ehReservado(caminho: string): boolean {
  const c = caminho.toLowerCase();
  return PREFIXOS_RESERVADOS.some((p) => c === p || c.startsWith(`${p}/`));
}

/**
 * Caminhos (a partir de `/`) que o SW guarda na instalacao. `arquivos` sao relativos a
 * `dist/`. Lanca se algum for da API: o cache nunca pode ter rota `/api`.
 */
export function listarShell(arquivos: readonly string[]): string[] {
  const shell = arquivos
    .map((a) => `/${a.replaceAll("\\", "/").replace(/^\/+/, "")}`)
    .filter((c) => c !== "/sw.js" && !c.endsWith(".map"));
  const proibidos = shell.filter(ehReservado);
  if (proibidos.length > 0) {
    throw new Error(`o shell do SW nao pode ter rota da API: ${proibidos.join(", ")}`);
  }
  if (!shell.includes("/index.html")) {
    throw new Error("o shell do SW precisa do /index.html (abrir offline)");
  }
  return shell.sort();
}

/** Versao do shell: muda quando qualquer byte de qualquer arquivo muda. */
export function versaoDoShell(conteudos: ReadonlyArray<readonly [string, Uint8Array]>): string {
  const hash = createHash("sha256");
  for (const [caminho, conteudo] of [...conteudos].sort(([a], [b]) => a.localeCompare(b))) {
    hash.update(caminho).update("\0").update(conteudo).update("\0");
  }
  return hash.digest("hex").slice(0, 16);
}

const LINHA_VERSAO = 'const VERSAO = "dev";';
const LINHA_SHELL = "const SHELL = [];";

/** Preenche o modelo do SW. Lanca se o modelo mudou e as linhas marcadas sumiram. */
export function montarServiceWorker(
  modelo: string,
  versao: string,
  shell: readonly string[],
): string {
  if (!modelo.includes(LINHA_VERSAO) || !modelo.includes(LINHA_SHELL)) {
    throw new Error("pwa/sw.js: linhas de VERSAO/SHELL nao encontradas no modelo");
  }
  if (!/^[0-9a-z-]+$/.test(versao)) {
    throw new Error(`versao invalida para o SW: ${versao}`);
  }
  return modelo
    .replace(LINHA_VERSAO, `const VERSAO = ${JSON.stringify(versao)};`)
    .replace(LINHA_SHELL, `const SHELL = ${JSON.stringify(shell)};`);
}

/**
 * URLs que podem aparecer no pacote. Nenhuma e requisitada (a CSP `connect-src 'self'`
 * bloquearia de qualquer forma); sao identificadores ou texto de mensagem de erro:
 * - namespaces XML/SVG/MathML do W3C (React DOM e o icone SVG);
 * - `http://localhost`: base fixa que o React Router usa para interpretar caminhos
 *   relativos com `new URL(...)` (nunca e acessada);
 * - links de documentacao dentro de mensagens de erro do React e do React Router.
 */
export const URLS_PERMITIDAS: readonly RegExp[] = [
  /^http:\/\/www\.w3\.org\/(1998\/Math\/MathML|1999\/xhtml|1999\/xlink|2000\/svg|XML\/1998\/namespace)$/,
  /^http:\/\/localhost$/,
  /^https:\/\/reactjs\.org\/docs\/error-decoder\.html\?invariant=$/,
  /^https:\/\/react\.dev\/errors\/\d*$/,
  /^https:\/\/reactrouter\.com\/en\/main\/routers\/picking-a-router\.?$/,
  /^https:\/\/github\.com\/ungap\/url-search-params\.?$/,
];

/** URLs `http(s)://` no texto que nao estao na lista permitida. */
export function urlsExternas(texto: string): string[] {
  const achadas = texto.match(/https?:\/\/[^\s"'`<>()\\]*/g) ?? [];
  return [...new Set(achadas)].filter((u) => !URLS_PERMITIDAS.some((p) => p.test(u)));
}

const EXTENSOES_TEXTO = /\.(html|js|mjs|css|json|webmanifest|svg|txt)$/i;

function listarArquivos(pasta: string): string[] {
  return readdirSync(pasta, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(pasta, join(e.parentPath, e.name)).replaceAll("\\", "/"));
}

export interface OpcoesPwa {
  /** Orcamento de JS da 1a visita (KB gzip): JS inicial + sw.js. */
  readonly limiteKb: number;
  /** Bytes gzip do JS inicial medidos no `generateBundle` (plugin de orcamento). */
  readonly jsInicialBytes: () => number;
}

export function pwa(opcoes: OpcoesPwa): Plugin {
  let saida = "dist";
  return {
    name: "assistente-pwa",
    apply: "build",
    configResolved(config) {
      saida = resolve(config.root, config.build.outDir);
    },
    closeBundle: {
      order: "post",
      handler() {
        const arquivos = listarArquivos(saida);
        const shell = listarShell(arquivos);
        const versao = versaoDoShell(
          shell.map((c) => [c, readFileSync(join(saida, c.slice(1)))] as const),
        );
        const sw = montarServiceWorker(readFileSync(MODELO_SW, "utf8"), versao, shell);
        writeFileSync(join(saida, "sw.js"), sw);

        const externas: string[] = [];
        for (const arquivo of [...arquivos, "sw.js"]) {
          if (EXTENSOES_TEXTO.test(arquivo)) {
            for (const url of urlsExternas(readFileSync(join(saida, arquivo), "utf8"))) {
              externas.push(`${arquivo}: ${url}`);
            }
          }
        }
        if (externas.length > 0) {
          throw new Error(`URL externa no pacote (RNF-01):\n  ${externas.join("\n  ")}`);
        }

        const swGzip = gzipSync(sw).length;
        const total = (opcoes.jsInicialBytes() + swGzip) / 1024;
        process.stdout.write(
          `[pwa] sw.js: ${(sw.length / 1024).toFixed(1)} KB (${(swGzip / 1024).toFixed(1)} KB gzip), ` +
            `${shell.length} arquivo(s) no shell, versao ${versao}\n` +
            `[orcamento] JS da 1a visita (inicial + sw.js): ${total.toFixed(1)} KB gzip ` +
            `(limite ${opcoes.limiteKb} KB)\n`,
        );
        if (total > opcoes.limiteKb) {
          throw new Error(
            `JS da 1a visita ${total.toFixed(1)} KB gzip passou do orcamento de ${opcoes.limiteKb} KB`,
          );
        }
      },
    },
  };
}
