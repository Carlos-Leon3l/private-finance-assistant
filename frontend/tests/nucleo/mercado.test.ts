import { describe, expect, it } from "vitest";
import {
  descreverVariacao,
  ehPeriodoMercado,
  formatarBase100,
  formatarDataMercado,
  formatarNumeroE4,
  formatarReaisE4,
  formatarTaxaE4,
  formatarVariacaoE4,
  mensagemDoCodigoMercado,
  validarTicker,
  validarUrlFeed,
} from "../../src/nucleo/mercado";

describe("nucleo/mercado: so formatacao de e4", () => {
  it("taxa e4 em %", () => {
    expect(formatarTaxaE4(112_500)).toBe("11,25%");
    expect(formatarTaxaE4(3_900)).toBe("0,39%");
    expect(formatarTaxaE4(-12_345)).toBe("-1,23%");
    expect(formatarTaxaE4(null)).toBe("—");
  });

  it("valor e4: numero e reais, com milhar e arredondamento meio-afastando", () => {
    expect(formatarReaisE4(54_321, 4)).toBe("R$ 5,4321");
    expect(formatarReaisE4(54_321)).toBe("R$ 5,43");
    expect(formatarNumeroE4(1_284_567_800, 2)).toBe("128.456,78");
    expect(formatarNumeroE4(1_284_567_800, 0)).toBe("128.457");
    expect(formatarNumeroE4(5, 3)).toBe("0,001");
    expect(formatarNumeroE4(-49, 2)).toBe("0,00");
    expect(formatarNumeroE4(1.5, 2)).toBe("—");
    expect(formatarBase100(1_000_000)).toBe("100,00");
    expect(formatarBase100(1_051_234)).toBe("105,12");
  });

  it("variacao com sinal, direcao e palavra", () => {
    expect(formatarVariacaoE4(12_300)).toEqual({
      texto: "+1,23%",
      direcao: "sobe",
      palavra: "alta",
    });
    expect(formatarVariacaoE4(-4_000)).toEqual({
      texto: "-0,40%",
      direcao: "desce",
      palavra: "queda",
    });
    expect(formatarVariacaoE4(40)).toEqual({
      texto: "0,00%",
      direcao: "neutro",
      palavra: "estável",
    });
    expect(formatarVariacaoE4(null)).toBeNull();
    const v = formatarVariacaoE4(-4_000);
    expect(v === null ? "" : descreverVariacao(v)).toBe("queda de 0,40%");
  });

  it("datas e periodos", () => {
    expect(formatarDataMercado("2026-12-04")).toBe("04/12/2026");
    expect(formatarDataMercado(null)).toBe("—");
    expect(ehPeriodoMercado("5a")).toBe(true);
    expect(ehPeriodoMercado("2a")).toBe(false);
  });

  it("validacoes com a mesma regra da API", () => {
    expect(validarTicker("petr4.sa")).toBeNull();
    expect(validarTicker("^BVSP")).toBeNull();
    expect(validarTicker("USDBRL=X")).toBeNull();
    expect(validarTicker("PETR 4")).not.toBeNull();
    expect(validarTicker("")).not.toBeNull();
    expect(validarTicker("A".repeat(16))).not.toBeNull();
    expect(validarUrlFeed("https://feeds.exemplo/rss")).toBeNull();
    expect(validarUrlFeed("http://feeds.exemplo/rss")).not.toBeNull();
    expect(validarUrlFeed("nao e url")).not.toBeNull();
  });

  it("codigos RFC 7807 do mercado tem texto amigavel", () => {
    expect(mensagemDoCodigoMercado("ativo_duplicado")).toBe("Esse ativo já está na lista.");
    expect(mensagemDoCodigoMercado("outro")).toBeUndefined();
    // Fase 3a: lista da casa x lista pessoal (RF-11).
    expect(mensagemDoCodigoMercado("ja_na_casa")).toMatch(/lista da casa/);
    expect(mensagemDoCodigoMercado("limite_lista_pessoal")).toMatch(/Sua lista já tem 20/);
    expect(mensagemDoCodigoMercado("limite_coleta")).toMatch(/120 códigos diferentes/);
    expect(mensagemDoCodigoMercado("so_admin")).toMatch(/Só quem administra/);
    expect(mensagemDoCodigoMercado("limite_ativos")).toMatch(/lista da casa já tem 30/);
  });
});
