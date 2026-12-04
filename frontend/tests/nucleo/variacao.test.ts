import { describe, expect, it } from "vitest";
import {
  formatarPercentualDoTexto,
  fracaoDoPercentual,
  variacaoPercentual,
} from "../../src/nucleo/dominio/variacao";

describe("variacaoPercentual (exibicao, inteiros/bigint)", () => {
  it("sobe, desce e estavel", () => {
    expect(variacaoPercentual(112_000, 100_000)).toEqual({ direcao: "sobe", texto: "12%" });
    expect(variacaoPercentual(75_000, 100_000)).toEqual({ direcao: "desce", texto: "25%" });
    expect(variacaoPercentual(100_200, 100_000)).toEqual({ direcao: "neutro", texto: "0,2%" });
  });
  it("arredonda meio-afastando-do-zero a 1 casa", () => {
    // 1/8 = 12,5% exato; 1/16 = 6,25% -> 6,3%; -1/16 -> 6,3% descendo
    expect(variacaoPercentual(9, 8)).toEqual({ direcao: "sobe", texto: "12,5%" });
    expect(variacaoPercentual(17, 16)).toEqual({ direcao: "sobe", texto: "6,3%" });
    expect(variacaoPercentual(15, 16)).toEqual({ direcao: "desce", texto: "6,3%" });
  });
  it("base negativa usa o modulo; base zero nao compara", () => {
    expect(variacaoPercentual(-50, -100)).toEqual({ direcao: "sobe", texto: "50%" });
    expect(variacaoPercentual(5, 0)).toBeNull();
  });
  it("nao estoura com valores grandes", () => {
    expect(variacaoPercentual(2 * 10 ** 12, 10 ** 12)).toEqual({ direcao: "sobe", texto: "100%" });
  });
});

describe("percentual em texto do backend", () => {
  it("formata em pt-BR com ate 1 casa", () => {
    expect(formatarPercentualDoTexto("32.50")).toBe("32,5%");
    expect(formatarPercentualDoTexto("45.00")).toBe("45%");
    expect(formatarPercentualDoTexto("0.04")).toBe("0%");
    expect(formatarPercentualDoTexto("99.95")).toBe("100%");
    expect(formatarPercentualDoTexto(null)).toBeNull();
    expect(formatarPercentualDoTexto("abc")).toBeNull();
  });
  it("fracao para a barra", () => {
    expect(fracaoDoPercentual("85.00")).toBe(0.85);
    expect(fracaoDoPercentual("130.5")).toBe(1.305);
    expect(fracaoDoPercentual(null)).toBe(0);
  });
});
