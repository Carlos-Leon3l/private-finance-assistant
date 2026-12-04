import { describe, expect, it } from "vitest";
import {
  type ArmazenamentoLocal,
  boasVindasDispensadas,
  CHAVE_BOAS_VINDAS,
  CHAVE_MENU,
  CHAVE_TEMA,
  CHAVES_LOCAIS,
  type ChaveLocal,
  dispensarBoasVindas,
  ehChaveLocal,
  ehEstadoMenu,
  gravarPreferencia,
  gravarPreferenciaMenu,
  gravarPreferenciaTema,
  lerPreferencia,
  lerPreferenciaMenu,
  MENU_PADRAO,
} from "../../src/nucleo";

function memoria(inicial: Record<string, string> = {}): ArmazenamentoLocal & {
  valores: Record<string, string>;
} {
  const valores = { ...inicial };
  return {
    valores,
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

const quebrado: ArmazenamentoLocal = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("lista branca do localStorage (CHAVES_LOCAIS)", () => {
  it("so tema, menu e boas-vindas", () => {
    expect([...CHAVES_LOCAIS].sort()).toEqual([CHAVE_BOAS_VINDAS, CHAVE_MENU, CHAVE_TEMA].sort());
    expect(CHAVES_LOCAIS.every((c) => c.startsWith("assistente."))).toBe(true);
    expect(ehChaveLocal(CHAVE_MENU)).toBe(true);
    expect(ehChaveLocal("assistente.extrato")).toBe(false);
    expect(ehChaveLocal(42)).toBe(false);
  });

  it("gravarPreferencia recusa chave fora da lista e nao toca o armazenamento", () => {
    const m = memoria();
    expect(gravarPreferencia(m, "assistente.saldo" as ChaveLocal, "1")).toBe(false);
    expect(lerPreferencia(m, "token" as ChaveLocal, ehEstadoMenu, MENU_PADRAO)).toBe(MENU_PADRAO);
    expect(m.valores).toEqual({});
  });

  it("todas as gravacoes de preferencia caem dentro da lista", () => {
    const m = memoria();
    gravarPreferenciaTema(m, "bege");
    gravarPreferenciaMenu(m, "recolhido");
    for (const chave of Object.keys(m.valores)) {
      expect(ehChaveLocal(chave), chave).toBe(true);
    }
  });
});

describe("preferencia do menu lateral", () => {
  it("le o valor gravado; invalido, ausente ou sem armazenamento vira o padrao", () => {
    expect(MENU_PADRAO).toBe("expandido");
    expect(lerPreferenciaMenu(memoria({ [CHAVE_MENU]: "recolhido" }))).toBe("recolhido");
    expect(lerPreferenciaMenu(memoria({ [CHAVE_MENU]: "expandido" }))).toBe("expandido");
    for (const invalido of ["", "RECOLHIDO", "true", "<script>"]) {
      expect(lerPreferenciaMenu(memoria({ [CHAVE_MENU]: invalido }))).toBe(MENU_PADRAO);
    }
    expect(lerPreferenciaMenu(memoria())).toBe(MENU_PADRAO);
    expect(lerPreferenciaMenu(null)).toBe(MENU_PADRAO);
    expect(lerPreferenciaMenu(undefined)).toBe(MENU_PADRAO);
    expect(lerPreferenciaMenu(quebrado)).toBe(MENU_PADRAO);
  });

  it("grava so estados validos, na chave do menu, sem lancar", () => {
    const m = memoria();
    expect(gravarPreferenciaMenu(m, "recolhido")).toBe(true);
    expect(m.valores).toEqual({ [CHAVE_MENU]: "recolhido" });
    expect(gravarPreferenciaMenu(m, "aberto" as never)).toBe(false);
    expect(m.valores).toEqual({ [CHAVE_MENU]: "recolhido" });
    expect(gravarPreferenciaMenu(quebrado, "expandido")).toBe(false);
    expect(gravarPreferenciaMenu(null, "expandido")).toBe(false);
  });
});

describe("boas-vindas (cartao Primeiros passos)", () => {
  it("so grava `dispensado` na chave propria e le de volta", () => {
    const m = memoria();
    expect(boasVindasDispensadas(m)).toBe(false);
    expect(dispensarBoasVindas(m)).toBe(true);
    expect(m.valores).toEqual({ [CHAVE_BOAS_VINDAS]: "dispensado" });
    expect(boasVindasDispensadas(m)).toBe(true);
  });
  it("valor desconhecido ou armazenamento quebrado: nao dispensado, sem lancar", () => {
    expect(boasVindasDispensadas(memoria({ [CHAVE_BOAS_VINDAS]: "talvez" }))).toBe(false);
    expect(boasVindasDispensadas(quebrado)).toBe(false);
    expect(dispensarBoasVindas(quebrado)).toBe(false);
    expect(boasVindasDispensadas(null)).toBe(false);
  });
});
