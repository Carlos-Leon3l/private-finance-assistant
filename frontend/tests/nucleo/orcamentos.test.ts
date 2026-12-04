import { describe, expect, it, vi } from "vitest";
import {
  type ClienteApi,
  centavosParaCampo,
  chavesInvalidadas,
  criarEndpoints,
  formatarMetaReais,
  mapaMetas,
  parseReaisParaCentavos,
} from "../../src/nucleo";

const aceito = (entrada: string) => {
  const r = parseReaisParaCentavos(entrada);
  if (!r.ok) {
    throw new Error(`${entrada} deveria ser aceito: ${r.mensagem}`);
  }
  return r.centavos;
};
const recusado = (entrada: string) => parseReaisParaCentavos(entrada).ok === false;

describe("parseReaisParaCentavos", () => {
  it("aceita milhar com ponto, decimal com virgula, prefixo R$ e espacos", () => {
    expect(aceito("1.200")).toBe(120000);
    expect(aceito("1200,50")).toBe(120050);
    expect(aceito("R$ 450")).toBe(45000);
    expect(aceito("R$ 1.200,5")).toBe(120050);
    expect(aceito("R$1.234.567,89")).toBe(123456789);
    expect(aceito("450,05")).toBe(45005);
    expect(aceito("  0,50 ")).toBe(50);
  });

  it("aceita decimal com ponto quando nao ha milhar", () => {
    expect(aceito("1200.50")).toBe(120050);
    expect(aceito("1.5")).toBe(150);
    expect(aceito("1.20")).toBe(120);
  });

  it("rejeita zero, negativos, vazio, texto e mais de 2 casas", () => {
    for (const ruim of ["0", "0,00", "00", "-5", "", "abc", "12,3,4", "1,555", "1.2345", "1,"]) {
      expect(recusado(ruim), ruim).toBe(true);
    }
  });

  it("rejeita valor que nao cabe em centavos seguros", () => {
    expect(recusado("90.071.992.547.409,92")).toBe(true);
  });

  it("aceita exatamente o teto da API (10^12 centavos) e rejeita um centavo acima", () => {
    expect(aceito("10.000.000.000")).toBe(1_000_000_000_000);
    expect(aceito("10.000.000.000,00")).toBe(1_000_000_000_000);
    expect(parseReaisParaCentavos("10.000.000.000,01")).toEqual({
      ok: false,
      mensagem: "Valor máximo: R$ 10.000.000.000,00.",
    });
    expect(recusado("10.000.000.001")).toBe(true);
  });

  it("devolve a mensagem em portugues quando recusa", () => {
    const r = parseReaisParaCentavos("0");
    expect(r.ok === false && r.mensagem).toContain("maior que zero");
  });
});

describe("formatacao e campo", () => {
  it("formata meta inteira sem centavos e com centavos quando houver", () => {
    expect(formatarMetaReais(120000)).toBe("R$ 1.200");
    expect(formatarMetaReais(120050)).toBe("R$ 1.200,50");
    expect(formatarMetaReais(50)).toBe("R$ 0,50");
  });

  it("volta do centavos para o campo e o parse fecha o ciclo", () => {
    expect(centavosParaCampo(120000)).toBe("1200");
    expect(centavosParaCampo(120050)).toBe("1200,50");
    expect(centavosParaCampo(undefined)).toBe("");
    for (const c of [1, 99, 100, 120050, 9_000_000]) {
      expect(aceito(centavosParaCampo(c))).toBe(c);
    }
  });

  it("mapa de metas por categoria", () => {
    const mapa = mapaMetas([{ categoria_id: 3, limite_centavos: 1000 }]);
    expect(mapa.get(3)).toBe(1000);
    expect(mapa.has(4)).toBe(false);
  });
});

describe("endpoints de metas", () => {
  const cliente = {
    get: vi.fn(async () => []),
    put: vi.fn(async (_c: string, corpo: unknown) => corpo),
    delete: vi.fn(async () => undefined),
  } as unknown as ClienteApi;
  const api = criarEndpoints(cliente);

  it("lista, define (PUT com limite_centavos) e remove (DELETE)", async () => {
    await api.orcamentos();
    expect(cliente.get).toHaveBeenLastCalledWith("/orcamentos", {});
    await api.definirOrcamento(4, 45000);
    expect(cliente.put).toHaveBeenLastCalledWith("/orcamentos/4", { limite_centavos: 45000 }, {});
    await api.removerOrcamento(4);
    expect(cliente.delete).toHaveBeenLastCalledWith("/orcamentos/4", {});
  });

  it("recusa limite que nao e inteiro positivo em centavos", () => {
    expect(() => api.definirOrcamento(4, 0)).toThrow(RangeError);
    expect(() => api.definirOrcamento(4, 10.5)).toThrow(RangeError);
    expect(() => api.definirOrcamento(0, 100)).toThrow(RangeError);
    expect(() => api.definirOrcamento(4, 1_000_000_000_001)).toThrow(RangeError);
  });
});

describe("invalidacao de metas", () => {
  it("salvar e remover meta invalidam orcamentos e analise", () => {
    expect(chavesInvalidadas("definir_orcamento")).toEqual([["orcamentos"], ["analise"]]);
    expect(chavesInvalidadas("remover_orcamento")).toEqual([["orcamentos"], ["analise"]]);
  });
});
