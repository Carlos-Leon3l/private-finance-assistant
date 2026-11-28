/**
 * Fronteira de camadas (RF-00b): nucleo/ e TypeScript puro e estilo/ e CSS puro.
 * Trocar React/Vite deve exigir reescrever so ui/ + main.tsx + config de build.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, posix, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = resolve(__dirname, "../..");
const NUCLEO = join(RAIZ, "src", "nucleo");
const ESTILO = join(RAIZ, "src", "estilo");

const PROIBIDOS: readonly RegExp[] = [
  /^react($|\/)/,
  /^react-dom($|\/)/,
  /^react-router/,
  /^@tanstack\//,
  /^vite/,
  /^@vitejs\//,
  /^virtual:/,
];

function listar(pasta: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) {
      saida.push(...listar(caminho));
    } else {
      saida.push(caminho);
    }
  }
  return saida;
}

function relativoPosix(de: string, para: string): string {
  return relative(de, para).replaceAll("\\", "/");
}

/** Especificadores de modulo usados no codigo (import/export/import()/require). */
function especificadores(codigo: string): string[] {
  const padroes = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const achados: string[] = [];
  for (const padrao of padroes) {
    for (const m of codigo.matchAll(padrao)) {
      if (m[1] !== undefined) {
        achados.push(m[1]);
      }
    }
  }
  return achados;
}

/**
 * Violacoes num arquivo do nucleo. `pasta` e a pasta do arquivo relativa a `src/nucleo`
 * (ex.: "api"), usada para saber se um import relativo sai do nucleo.
 */
function violacoes(codigo: string, pasta = ""): string[] {
  const erros: string[] = [];
  for (const espec of especificadores(codigo)) {
    if (PROIBIDOS.some((p) => p.test(espec))) {
      erros.push(`importa "${espec}"`);
    }
    if (espec.startsWith(".")) {
      const destino = posix.normalize(posix.join("nucleo", pasta, espec));
      if (!destino.startsWith("nucleo/") && destino !== "nucleo") {
        erros.push(`importa de fora do nucleo "${espec}"`);
      }
    }
    if (/\.(css|scss|tsx|jsx)($|\?)/.test(espec)) {
      erros.push(`importa "${espec}" (nucleo nao conhece CSS nem componentes)`);
    }
  }
  if (/\bimport\s*\.\s*meta\b/.test(codigo)) {
    erros.push("usa import.meta");
  }
  return erros;
}

describe("fronteira do nucleo", () => {
  const arquivos = listar(NUCLEO);

  it("o detector pega o que deve pegar (autoteste)", () => {
    expect(violacoes('import { useState } from "react";')).toHaveLength(1);
    expect(violacoes("import { createRoot } from 'react-dom/client';")).toHaveLength(1);
    expect(violacoes('import { Link } from "react-router";')).toHaveLength(1);
    expect(violacoes('import { Link } from "react-router-dom";')).toHaveLength(1);
    expect(violacoes('import { useQuery } from "@tanstack/react-query";')).toHaveLength(1);
    expect(violacoes('import { defineConfig } from "vite";')).toHaveLength(1);
    expect(violacoes('import x from "vite-plugin-pwa";')).toHaveLength(1);
    expect(violacoes('import x from "virtual:pwa-register";')).toHaveLength(1);
    expect(violacoes('export * from "react";')).toHaveLength(1);
    expect(violacoes('const m = await import("react");')).toHaveLength(1);
    expect(violacoes("const base = import.meta.env.VITE_API_BASE;")).toHaveLength(1);
    expect(violacoes("const base = import .meta;")).toHaveLength(1);
    expect(violacoes('import "../../estilo/base.css";', "dominio")).not.toHaveLength(0);
    expect(violacoes('import { App } from "../../ui/app/App";', "api")).not.toHaveLength(0);
    expect(violacoes('import { ErroApi } from "./cliente";', "api")).toEqual([]);
    expect(violacoes('import { formatar } from "../dominio/dinheiro";', "api")).toEqual([]);
    expect(violacoes('export { criarCliente } from "./api/cliente";')).toEqual([]);
  });

  it("existe codigo no nucleo para verificar", () => {
    expect(arquivos.length).toBeGreaterThanOrEqual(4);
  });

  it("so contem .ts (sem componentes .tsx, sem CSS)", () => {
    const fora = arquivos.filter((a) => extname(a) !== ".ts").map((a) => relativoPosix(RAIZ, a));
    expect(fora).toEqual([]);
  });

  it("nenhum arquivo importa react/@tanstack/vite/virtual nem usa import.meta", () => {
    const problemas: string[] = [];
    for (const arquivo of arquivos) {
      const rel = relativoPosix(NUCLEO, arquivo);
      const pasta = posix.dirname(rel) === "." ? "" : posix.dirname(rel);
      for (const erro of violacoes(readFileSync(arquivo, "utf8"), pasta)) {
        problemas.push(`src/nucleo/${rel}: ${erro}`);
      }
    }
    expect(problemas).toEqual([]);
  });
});

describe("fronteira do estilo", () => {
  it("estilo/ contem apenas .css (sem CSS-in-JS)", () => {
    const arquivos = listar(ESTILO);
    expect(arquivos.length).toBeGreaterThanOrEqual(1);
    const fora = arquivos.filter((a) => extname(a) !== ".css").map((a) => relativoPosix(RAIZ, a));
    expect(fora).toEqual([]);
  });
});
