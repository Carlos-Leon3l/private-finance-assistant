/**
 * Tokens dos temas (RF-01, RNF-04): contraste WCAG AA, bege sem azul, escuro sem preto
 * puro e sem superficie azulada. Le src/estilo/temas.css como texto (CSS puro).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(resolve(__dirname, "../../src/estilo/temas.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

type Tokens = Record<string, string>;

function blocos(): Array<{ seletor: string; tokens: Tokens }> {
  const saida: Array<{ seletor: string; tokens: Tokens }> = [];
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const seletor = (m[1] ?? "")
      .replace(/^[\s\S]*\{/, "")
      .replace(/\s+/g, " ")
      .trim();
    const tokens: Tokens = {};
    for (const d of (m[2] ?? "").matchAll(/--cor-([\w-]+)\s*:\s*([^;]+);/g)) {
      tokens[d[1] ?? ""] = (d[2] ?? "").trim().toLowerCase();
    }
    saida.push({ seletor, tokens });
  }
  return saida;
}

function bloco(seletor: string): Tokens {
  const achado = blocos().find((b) => b.seletor === seletor);
  if (achado === undefined) {
    throw new Error(`bloco ausente: ${seletor}`);
  }
  return achado.tokens;
}

const TEMAS = {
  claro: bloco(':root, [data-tema="claro"]'),
  escuro: bloco('[data-tema="escuro"]'),
  bege: bloco('[data-tema="bege"]'),
} as const;
const SISTEMA_ESCURO = bloco(':root:not([data-tema]), :root[data-tema="sistema"]');

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/.exec(hex);
  if (m === null) {
    throw new Error(`cor nao e #rrggbb: ${hex}`);
  }
  const n = Number.parseInt(m[1] ?? "", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminancia(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

function cor(tokens: Tokens, nome: string): string {
  const valor = tokens[nome];
  if (valor === undefined) {
    throw new Error(`token --cor-${nome} ausente`);
  }
  return valor;
}

const SUPERFICIES = ["fundo", "superficie-1", "superficie-2", "superficie-3"];
const SERIES = Array.from({ length: 8 }, (_, i) => `serie-${i + 1}`);

/** Falhas no formato "tema: frente sobre fundo = 3.21 (< 4.5)". */
function verificar(
  pares: Array<[frente: string, fundos: string[], minimo: number]>,
): Array<string> {
  const falhas: string[] = [];
  for (const [nome, tokens] of Object.entries(TEMAS)) {
    for (const [frente, fundos, minimo] of pares) {
      for (const fundo of fundos) {
        const r = contraste(cor(tokens, frente), cor(tokens, fundo));
        if (r < minimo) {
          falhas.push(`${nome}: ${frente} sobre ${fundo} = ${r.toFixed(2)} (< ${minimo})`);
        }
      }
    }
  }
  return falhas;
}

describe("temas.css: estrutura", () => {
  it("os 3 temas definem exatamente os mesmos tokens", () => {
    const nomes = Object.keys(TEMAS.claro).sort();
    expect(nomes.length).toBeGreaterThanOrEqual(30);
    expect(Object.keys(TEMAS.escuro).sort()).toEqual(nomes);
    expect(Object.keys(TEMAS.bege).sort()).toEqual(nomes);
  });

  it('"seguir o sistema" no escuro e copia exata do tema escuro', () => {
    expect(SISTEMA_ESCURO).toEqual(TEMAS.escuro);
  });

  it("tem 8 series distintas por tema", () => {
    for (const tokens of Object.values(TEMAS)) {
      const series = SERIES.map((s) => cor(tokens, s));
      expect(new Set(series).size).toBe(8);
    }
  });
});

describe("temas.css: contraste WCAG AA", () => {
  it("texto, texto-suave, entrada, saida e alerta >= 4,5:1 sobre fundo e superficies", () => {
    const textos = ["texto", "texto-suave", "entrada", "saida", "alerta"];
    expect(verificar(textos.map((t) => [t, SUPERFICIES, 4.5]))).toEqual([]);
  });

  it("texto sobre acento e selos (entrada/saida/alerta sobre seu -fundo) >= 4,5:1", () => {
    expect(
      verificar([
        ["acento-texto", ["acento", "acento-forte"], 4.5],
        ["entrada", ["entrada-fundo"], 4.5],
        ["saida", ["saida-fundo"], 4.5],
        ["alerta", ["alerta-fundo"], 4.5],
        ["texto", ["entrada-fundo", "saida-fundo", "alerta-fundo"], 4.5],
      ]),
    ).toEqual([]);
  });

  it("acento (botao primario) >= 3:1 contra o fundo; foco >= 3:1 em todas as superficies", () => {
    expect(
      verificar([
        ["acento", ["fundo", "superficie-1"], 3],
        ["foco", SUPERFICIES, 3],
      ]),
    ).toEqual([]);
  });

  it("borda de controle (borda-forte) >= 3:1 sobre fundo e superficies 1-2", () => {
    expect(verificar([["borda-forte", ["fundo", "superficie-1", "superficie-2"], 3]])).toEqual([]);
  });

  it("series e marcas do grafico >= 3:1 contra o fundo e a superficie do cartao", () => {
    const marcas = [...SERIES, "grafico-entrada", "grafico-saida"];
    expect(verificar(marcas.map((m) => [m, ["fundo", "superficie-1"], 3]))).toEqual([]);
  });
});

describe("temas.css: temperatura", () => {
  /** Tokens de superficie e texto (tudo menos as series de grafico). */
  function superficiesETextos(tokens: Tokens): Array<[string, string]> {
    return Object.entries(tokens).filter(
      ([nome, valor]) => valor.startsWith("#") && !nome.startsWith("serie-"),
    );
  }

  it("bege: nenhum token de superficie/texto com azul dominante (B < R)", () => {
    const azuis = superficiesETextos(TEMAS.bege)
      .filter(([, valor]) => {
        const [r, , b] = rgb(valor);
        return b >= r;
      })
      .map(([nome, valor]) => `${nome}=${valor}`);
    expect(azuis).toEqual([]);
  });

  it("escuro: fundo nao e preto puro e nenhuma superficie tem B > R + 8", () => {
    expect(TEMAS.escuro.fundo).not.toBe("#000000");
    expect(luminancia(cor(TEMAS.escuro, "fundo"))).toBeGreaterThan(0.005);
    const superficies = [
      ...SUPERFICIES,
      "borda",
      "borda-forte",
      "texto",
      "texto-suave",
      "acento",
      "acento-forte",
      "acento-texto",
      "entrada-fundo",
      "saida-fundo",
      "alerta-fundo",
      "grafico-grade",
      "grafico-eixo",
    ];
    const azuladas = superficies
      .map((nome) => [nome, cor(TEMAS.escuro, nome)] as const)
      .filter(([, valor]) => {
        const [r, , b] = rgb(valor);
        return b > r + 8;
      })
      .map(([nome, valor]) => `${nome}=${valor}`);
    expect(azuladas).toEqual([]);
  });

  it("escuro: superficies em camadas por luminosidade (fundo < 1 < 2 < 3)", () => {
    const l = SUPERFICIES.map((s) => luminancia(cor(TEMAS.escuro, s)));
    for (let i = 1; i < l.length; i++) {
      expect(l[i]).toBeGreaterThan(l[i - 1] ?? 0);
    }
  });
});
