/**
 * Fronteira de camadas (RF-00b): nucleo/ e TypeScript puro e estilo/ e CSS puro.
 * Trocar React/Vite deve exigir reescrever so ui/ + main.tsx + config de build.
 *
 * LISTA BRANCA: no nucleo so valem especificadores relativos ("./" ou "../") que,
 * resolvidos, fiquem dentro de src/nucleo. Qualquer pacote (react, preact, vue, msw...),
 * caminho absoluto, alias, require(), import() nao literal, `/// <reference>` ou
 * `import.meta` reprova.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, posix, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = resolve(__dirname, "../..");
const NUCLEO = join(RAIZ, "src", "nucleo");
const ESTILO = join(RAIZ, "src", "estilo");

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

/** Especificador de import/export estatico: aceita aspas simples/duplas e crase. */
const ESTATICOS = [/\bfrom\s*(["'`])([^"'`]*)\1/g, /\bimport\s*(["'`])([^"'`]*)\1/g];

function avaliarEspecificador(espec: string, pasta: string): string | null {
  if (!espec.startsWith("./") && !espec.startsWith("../")) {
    return `especificador nao relativo "${espec}" (so ./ ou ../ dentro do nucleo)`;
  }
  const destino = posix.normalize(posix.join("nucleo", pasta, espec));
  if (destino !== "nucleo" && !destino.startsWith("nucleo/")) {
    return `especificador sai do nucleo "${espec}"`;
  }
  if (/\.(css|scss|sass|less|tsx|jsx|json|svg|png)($|\?)/.test(espec)) {
    return `especificador "${espec}" nao e modulo TS do nucleo`;
  }
  return null;
}

/**
 * Violacoes num arquivo do nucleo. `pasta` e a pasta do arquivo relativa a `src/nucleo`
 * (ex.: "api"), usada para resolver imports relativos.
 */
function violacoes(codigo: string, pasta = ""): string[] {
  const erros: string[] = [];

  for (const padrao of ESTATICOS) {
    for (const m of codigo.matchAll(padrao)) {
      const espec = m[2] ?? "";
      if (m[1] === "`") {
        erros.push(`especificador com crase "${espec}"`);
        continue;
      }
      const erro = avaliarEspecificador(espec, pasta);
      if (erro !== null) {
        erros.push(erro);
      }
    }
  }

  // import(...) dinamico: so string literal simples, e ela tambem passa pela lista branca.
  for (const m of codigo.matchAll(/\bimport\s*\(/g)) {
    const resto = codigo.slice((m.index ?? 0) + m[0].length);
    const literal = /^\s*(["'])([^"'`$\\]*)\1\s*[,)]/.exec(resto);
    if (literal === null) {
      erros.push("import() com argumento nao literal (crase, variavel ou expressao)");
      continue;
    }
    const erro = avaliarEspecificador(literal[2] ?? "", pasta);
    if (erro !== null) {
      erros.push(erro);
    }
  }

  if (/\brequire\s*\(/.test(codigo)) {
    erros.push("usa require()");
  }
  if (/\/\/\/\s*<reference\b/.test(codigo)) {
    erros.push("usa diretiva /// <reference>");
  }
  if (/\bimport\s*\.\s*meta\b/.test(codigo)) {
    erros.push("usa import.meta");
  }
  return erros;
}

describe("fronteira do nucleo (lista branca)", () => {
  const arquivos = listar(NUCLEO);

  it("autoteste: reprova cada brecha conhecida", () => {
    const reprovados: Array<[string, string?]> = [
      ['import { useState } from "react";'],
      ['import { h } from "preact";'],
      ['import { ref } from "vue";'],
      ['import { http } from "msw";'],
      ['import { render } from "@testing-library/react";'],
      ["import { createRoot } from 'react-dom/client';"],
      ['import { useQuery } from "@tanstack/react-query";'],
      ['import { defineConfig } from "vite";'],
      ['import x from "virtual:pwa-register";'],
      ['import fs from "node:fs";'],
      ['import { App } from "/src/ui/app/App";'],
      ['import { App } from "@/ui/app/App";'],
      ['import { App } from "~/ui/app/App";'],
      ['import { x } from "../ui/x";'],
      ['import { App } from "../../ui/app/App";', "api"],
      ['import "../../estilo/base.css";', "dominio"],
      ['import "./tema.css";'],
      ['export * from "react";'],
      ["import { x } from `react`;"],
      ['const m = await import("react");'],
      ["const m = await import(`react`);"],
      ["const m = await import(`./$" + "{nome}`);"],
      ["const m = await import(nome);"],
      ['const m = await import("./a" + b);'],
      ['const r = require("react");'],
      ['const r = require("./local");'],
      ['import x = require("react");'],
      ['/// <reference types="vite/client" />'],
      ['/// <reference path="../../ui/tipos.d.ts" />'],
      ["const base = import.meta.env.VITE_API_BASE;"],
      ["const base = import .meta;"],
    ];
    for (const [codigo, pasta] of reprovados) {
      expect(violacoes(codigo, pasta), codigo).not.toEqual([]);
    }
  });

  it("autoteste: aprova imports relativos dentro do nucleo", () => {
    const aprovados: Array<[string, string?]> = [
      ['import { ErroApi } from "./cliente";', "api"],
      ['import { formatar } from "../dominio/dinheiro";', "api"],
      ['export { criarCliente } from "./api/cliente";'],
      ['export type { DataCivil } from "./dominio/datas";'],
      ['const m = await import("./dominio/datas");'],
      ["const texto = `sem import aqui`;"],
    ];
    for (const [codigo, pasta] of aprovados) {
      expect(violacoes(codigo, pasta), codigo).toEqual([]);
    }
  });

  it("existe codigo no nucleo para verificar", () => {
    expect(arquivos.length).toBeGreaterThanOrEqual(4);
  });

  it("so contem .ts (sem componentes .tsx, sem CSS)", () => {
    const fora = arquivos.filter((a) => extname(a) !== ".ts").map((a) => relativoPosix(RAIZ, a));
    expect(fora).toEqual([]);
  });

  it("todo arquivo do nucleo passa na lista branca", () => {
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

  it("tsconfig.nucleo.json compila so o nucleo e sem tipos globais (sem vite/client)", () => {
    const config = JSON.parse(readFileSync(join(RAIZ, "tsconfig.nucleo.json"), "utf8")) as {
      include?: string[];
      compilerOptions?: { types?: string[] };
    };
    expect(config.include).toEqual(["src/nucleo/**/*.ts"]);
    expect(config.compilerOptions?.types).toEqual([]);
    const pacote = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pacote.scripts.check).toContain("tsc --noEmit -p tsconfig.nucleo.json");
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
