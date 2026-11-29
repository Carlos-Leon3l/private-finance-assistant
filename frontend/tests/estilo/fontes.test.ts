/**
 * Fontes (RF-01): locais (@fontsource), so woff2, e com algarismos tabulares (`tnum`),
 * porque todo valor em dinheiro usa `font-variant-numeric: tabular-nums`.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const RAIZ = resolve(__dirname, "../..");
const CSS = readFileSync(resolve(RAIZ, "src/estilo/fontes.css"), "utf8");
const URLS = [...CSS.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1] ?? "");

/** Tags de recurso OpenType do GSUB de um arquivo WOFF 1.0 (tabelas zlib, faceis de ler). */
function recursosGsub(arquivoWoff: string): string[] {
  const b = readFileSync(arquivoWoff);
  expect(b.toString("ascii", 0, 4)).toBe("wOFF");
  const tabelas = b.readUInt16BE(12);
  for (let i = 0; i < tabelas; i++) {
    const o = 44 + i * 20;
    if (b.toString("ascii", o, o + 4) !== "GSUB") {
      continue;
    }
    const inicio = b.readUInt32BE(o + 4);
    const comprimido = b.readUInt32BE(o + 8);
    const original = b.readUInt32BE(o + 12);
    let t = b.subarray(inicio, inicio + comprimido);
    if (comprimido < original) {
      t = inflateSync(t);
    }
    const lista = t.readUInt16BE(6);
    const n = t.readUInt16BE(lista);
    return Array.from({ length: n }, (_, j) =>
      t.toString("ascii", lista + 2 + j * 6, lista + 6 + j * 6),
    );
  }
  return [];
}

describe("fontes.css", () => {
  it("declara 4 faces (2 pesos de cada familia), so woff2 do @fontsource", () => {
    expect(URLS).toHaveLength(4);
    for (const url of URLS) {
      expect(url).toMatch(/^@fontsource\/[\w-]+\/files\/[\w-]+-latin-\d{3}-normal\.woff2$/);
      expect(existsSync(resolve(RAIZ, "node_modules", url)), url).toBe(true);
    }
    expect(CSS).not.toMatch(/https?:\/\//);
    const faces = CSS.split("@font-face").slice(1);
    expect(faces).toHaveLength(4);
    for (const face of faces) {
      expect(face).toMatch(/font-display:\s*swap/);
    }
  });

  it("cada fonte tem algarismos tabulares (tnum)", () => {
    for (const url of URLS) {
      const woff = resolve(RAIZ, "node_modules", url.replace(/\.woff2$/, ".woff"));
      expect(recursosGsub(woff), url).toContain("tnum");
    }
  });

  it("tokens.css usa as duas familias declaradas", () => {
    const tokens = readFileSync(resolve(RAIZ, "src/estilo/tokens.css"), "utf8");
    expect(tokens).toMatch(/--fonte-titulo:\s*"Newsreader"/);
    expect(tokens).toMatch(/--fonte-texto:\s*"Atkinson Hyperlegible Next"/);
  });
});
