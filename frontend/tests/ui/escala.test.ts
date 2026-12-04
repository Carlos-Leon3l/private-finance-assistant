import { describe, expect, it } from "vitest";
import {
  dominio,
  idSvg,
  marcasDoEixo,
  percentual,
  pontosSparkline,
  posicaoNoEixo,
  tetoRedondo,
} from "../../src/ui/graficos/escala";

describe("tetoRedondo", () => {
  it.each([
    [0, 100],
    [-500, 100],
    [Number.NaN, 100],
    [1, 1],
    [3, 5],
    [99, 100],
    [101, 200],
    [2_100, 2_500],
    [715_000, 1_000_000],
    [Number.MAX_SAFE_INTEGER, 10_000_000_000_000_000],
  ])("%s -> %s", (v, esperado) => {
    expect(tetoRedondo(v)).toBe(esperado);
  });

  it("nunca fica abaixo do valor", () => {
    for (const v of [7, 12, 250, 251, 4_999, 123_456_789, 2 ** 31, 2 ** 52]) {
      expect(tetoRedondo(v)).toBeGreaterThanOrEqual(v);
    }
  });
});

describe("percentual", () => {
  it("mantem o sinal e limita a [-100, 100]", () => {
    expect(percentual(50, 200)).toBe(25);
    expect(percentual(-50, 200)).toBe(-25);
    expect(percentual(500, 200)).toBe(100);
    expect(percentual(-500, 200)).toBe(-100);
  });

  it("zero, teto invalido e valor nao finito -> 0", () => {
    expect(percentual(0, 100)).toBe(0);
    expect(percentual(10, 0)).toBe(0);
    expect(percentual(10, -5)).toBe(0);
    expect(percentual(Number.NaN, 100)).toBe(0);
  });

  it("valores enormes continuam proporcionais", () => {
    const max = Number.MAX_SAFE_INTEGER;
    expect(percentual(max, tetoRedondo(max))).toBeCloseTo(90.07, 1);
  });
});

describe("dominio e eixo", () => {
  it("so positivos: linha do zero embaixo e marcas teto/meio/zero", () => {
    const d = dominio([715_000, 640_075]);
    expect(d).toEqual({ positivo: 1_000_000, negativo: 0 });
    expect(posicaoNoEixo(0, d)).toBe(100);
    expect(marcasDoEixo(d)).toEqual([
      { valor: 1_000_000, posicao: 0 },
      { valor: 500_000, posicao: 50 },
      { valor: 0, posicao: 100 },
    ]);
  });

  it("todos zero (ou vazio): eixo minimo, sem dividir por zero", () => {
    for (const d of [dominio([0, 0]), dominio([])]) {
      expect(d).toEqual({ positivo: 100, negativo: 0 });
      expect(marcasDoEixo(d).map((m) => m.valor)).toEqual([100, 50, 0]);
    }
  });

  it("com negativo: zero no meio, negativo abaixo, valores com sinal nas marcas", () => {
    const d = dominio([500_000, -120_000]);
    expect(d).toEqual({ positivo: 500_000, negativo: 200_000 });
    const zero = posicaoNoEixo(0, d);
    expect(zero).toBeCloseTo((500_000 / 700_000) * 100);
    expect(posicaoNoEixo(-120_000, d)).toBeGreaterThan(zero);
    expect(posicaoNoEixo(500_000, d)).toBe(0);
    expect(marcasDoEixo(d).map((m) => m.valor)).toEqual([500_000, 0, -200_000]);
  });

  it("negativo pequeno ainda reserva espaco (>= 1/5 do positivo)", () => {
    const d = dominio([1_000_000, -1]);
    expect(d.negativo).toBeGreaterThanOrEqual(d.positivo / 5);
  });

  it("so negativos: zero no topo", () => {
    const d = dominio([-30_000, -5_000]);
    expect(d).toEqual({ positivo: 0, negativo: 50_000 });
    expect(posicaoNoEixo(0, d)).toBe(0);
    expect(marcasDoEixo(d).map((m) => m.valor)).toEqual([0, -25_000, -50_000]);
  });

  it("idSvg remove caracteres invalidos do useId", () => {
    expect(idSvg(":r1a:")).toBe("r1a");
  });
});

describe("pontosSparkline", () => {
  it("vazio -> sem pontos; 1 valor -> centro", () => {
    expect(pontosSparkline([], 76, 30)).toEqual([]);
    expect(pontosSparkline([5], 76, 30)).toEqual([{ x: 38, y: 2 }]);
  });
  it("distribui no x e inclui o zero no dominio (maior valor no topo)", () => {
    const [a, b, c] = pontosSparkline([0, 50, 100], 80, 30);
    expect([a?.x, b?.x, c?.x]).toEqual([0, 40, 80]);
    expect(a?.y).toBe(28);
    expect(c?.y).toBe(2);
    expect(b?.y).toBe(15);
  });
  it("negativos descem abaixo do zero", () => {
    const [a, b] = pontosSparkline([-10, 10], 40, 30);
    expect(a?.y).toBeGreaterThan(b?.y ?? 0);
  });
});
