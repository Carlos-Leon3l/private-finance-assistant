/**
 * Distancia de cor do metodo da skill dataviz: Delta E = distancia euclidiana em OKLab x100,
 * com simulacao de daltonismo de Machado, Oliveira & Fernandes (2009), severidade 1.0.
 */

type Vetor = [number, number, number];

const MACHADO: Record<"protan" | "deutan", [Vetor, Vetor, Vetor]> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

function linear(hex: string): Vetor {
  return [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Vetor;
}

function oklab([r, g, b]: Vetor): Vetor {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function simular(v: Vetor, tipo: "protan" | "deutan"): Vetor {
  const limitar = (c: number) => Math.max(0, Math.min(1, c));
  return MACHADO[tipo].map((linha) =>
    limitar(linha[0] * v[0] + linha[1] * v[1] + linha[2] * v[2]),
  ) as Vetor;
}

export function deltaE(a: string, b: string, tipo?: "protan" | "deutan"): number {
  const va = linear(a);
  const vb = linear(b);
  const pa = oklab(tipo === undefined ? va : simular(va, tipo));
  const pb = oklab(tipo === undefined ? vb : simular(vb, tipo));
  return 100 * Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]);
}
