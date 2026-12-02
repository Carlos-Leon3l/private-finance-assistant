import { gzipSync } from "node:zlib";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { pwa } from "./pwa/plugin.ts";

/** RNF-03: JS da 1a visita (entrada + imports estaticos + sw.js) <= 180 KB gzip. */
const ORCAMENTO_JS_INICIAL_KB = 180;
let bytesJsInicial = 0;

/**
 * Falha o build se o JS baixado na 1a visita passar do orcamento, ou se a prancha de
 * estilo (/estilo, so dev) vazar para o build de producao.
 */
function orcamentoJsInicial(limiteKb: number): Plugin {
  return {
    name: "orcamento-js-inicial",
    apply: "build",
    generateBundle(_opcoes, pacote) {
      const chunks = Object.values(pacote).filter((s) => s.type === "chunk");
      const porNome = new Map(chunks.map((c) => [c.fileName, c]));
      const iniciais = new Set<string>();
      const pendentes = chunks.filter((c) => c.isEntry).map((c) => c.fileName);
      while (pendentes.length > 0) {
        const nome = pendentes.pop() as string;
        if (iniciais.has(nome)) {
          continue;
        }
        iniciais.add(nome);
        pendentes.push(...(porNome.get(nome)?.imports ?? []));
      }
      let bytes = 0;
      for (const nome of iniciais) {
        bytes += gzipSync(porNome.get(nome)?.code ?? "").length;
      }
      bytesJsInicial = bytes;
      const kb = bytes / 1024;
      process.stdout.write(
        `\n[orcamento] JS inicial: ${kb.toFixed(1)} KB gzip (limite ${limiteKb} KB) em ${iniciais.size} arquivo(s)\n`,
      );
      if (kb > limiteKb) {
        this.error(`JS inicial ${kb.toFixed(1)} KB gzip passou do orcamento de ${limiteKb} KB`);
      }
      const vazou = chunks.filter((c) =>
        Object.keys(c.modules).some((m) => m.replaceAll("\\", "/").includes("/ui/app/prancha/")),
      );
      if (vazou.length > 0) {
        this.error(`a prancha de estilo (so dev) entrou no build: ${vazou.map((c) => c.fileName)}`);
      }
    },
  };
}

// Dev: 127.0.0.1:5173 com proxy /api -> API local (mesma origem para o navegador, RNF-02).
// Build: sem scripts inline (CSP do backend), sem URL externa (RNF-01) e com SW do shell (RF-08).
export default defineConfig({
  plugins: [
    react(),
    orcamentoJsInicial(ORCAMENTO_JS_INICIAL_KB),
    pwa({ limiteKb: ORCAMENTO_JS_INICIAL_KB, jsInicialBytes: () => bytesJsInicial }),
  ],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    // Nunca embutir assets como data: dentro do JS/CSS e nunca gerar script inline.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
  },
});
