import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ArmazenamentoTema,
  CHAVE_MENU,
  CHAVE_TEMA,
  ESTADOS_MENU,
  ehTema,
  gravarPreferenciaTema,
  lerPreferenciaTema,
  obterArmazenamento,
  proximoTema,
  resolverTema,
  TEMAS,
  type Tema,
} from "../../src/nucleo";

function memoria(inicial: Record<string, string> = {}): ArmazenamentoTema & {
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

const quebrado: ArmazenamentoTema = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
};

describe("preferencia de tema", () => {
  it("le o valor gravado e ignora valores desconhecidos", () => {
    expect(lerPreferenciaTema(memoria({ [CHAVE_TEMA]: "bege" }))).toBe("bege");
    expect(lerPreferenciaTema(memoria({ [CHAVE_TEMA]: "neon" }))).toBe("sistema");
    expect(lerPreferenciaTema(memoria())).toBe("sistema");
  });

  it("sem armazenamento ou com armazenamento quebrado segue o sistema, sem lancar", () => {
    expect(lerPreferenciaTema(null)).toBe("sistema");
    expect(lerPreferenciaTema(undefined)).toBe("sistema");
    expect(lerPreferenciaTema(quebrado)).toBe("sistema");
    expect(gravarPreferenciaTema(quebrado, "escuro")).toBe(false);
    expect(gravarPreferenciaTema(null, "escuro")).toBe(false);
  });

  it("grava so na chave permitida", () => {
    const m = memoria();
    expect(gravarPreferenciaTema(m, "escuro")).toBe(true);
    expect(m.valores).toEqual({ [CHAVE_TEMA]: "escuro" });
  });

  it("obterArmazenamento engole a excecao do acesso", () => {
    expect(
      obterArmazenamento(() => {
        throw new Error("SecurityError");
      }),
    ).toBeNull();
    const m = memoria();
    expect(obterArmazenamento(() => m)).toBe(m);
  });

  it("resolve o tema efetivo", () => {
    expect(resolverTema("sistema", true)).toBe("escuro");
    expect(resolverTema("sistema", false)).toBe("claro");
    expect(resolverTema("bege", true)).toBe("bege");
    expect(resolverTema("claro", true)).toBe("claro");
  });

  it("alterna em ciclo por todos os temas", () => {
    const vistos = new Set<string>();
    let t: Tema = TEMAS[0];
    for (let i = 0; i < TEMAS.length; i++) {
      vistos.add(t);
      t = proximoTema(t);
    }
    expect(t).toBe(TEMAS[0]);
    expect([...vistos].sort()).toEqual([...TEMAS].sort());
    expect(ehTema("escuro")).toBe(true);
    expect(ehTema(3)).toBe(false);
  });
});

describe("public/tema-inicial.js (aplicado antes da 1a pintura)", () => {
  const caminho = resolve(__dirname, "../../public/tema-inicial.js");
  const codigo = readFileSync(caminho, "utf8");

  function aplicar(acessoStorage: () => unknown): Record<string, string> {
    const raiz = { dataset: {} as Record<string, string> };
    const janela = {};
    Object.defineProperty(janela, "localStorage", { get: acessoStorage });
    new Function("window", "document", codigo)(janela, { documentElement: raiz });
    return raiz.dataset;
  }

  function executar(acessoStorage: () => unknown): string | undefined {
    return aplicar(acessoStorage).tema;
  }

  it("usa a mesma chave e os mesmos temas do nucleo", () => {
    expect(codigo).toContain(`"${CHAVE_TEMA}"`);
    for (const tema of TEMAS) {
      expect(codigo).toContain(`"${tema}"`);
    }
  });

  it("usa a mesma chave e os mesmos estados de menu do nucleo", () => {
    expect(codigo).toContain(`"${CHAVE_MENU}"`);
    for (const estado of ESTADOS_MENU) {
      expect(codigo).toContain(`"${estado}"`);
    }
  });

  it("aplica data-menu valido antes da 1a pintura e ignora invalido", () => {
    for (const estado of ESTADOS_MENU) {
      expect(aplicar(() => memoria({ [CHAVE_MENU]: estado })).menu).toBe(estado);
    }
    expect(aplicar(() => memoria({ [CHAVE_MENU]: "aberto" })).menu).toBeUndefined();
    expect(aplicar(() => memoria()).menu).toBeUndefined();
    expect(aplicar(() => quebrado)).toEqual({});
    expect(aplicar(() => memoria({ [CHAVE_TEMA]: "escuro", [CHAVE_MENU]: "recolhido" }))).toEqual({
      tema: "escuro",
      menu: "recolhido",
    });
  });

  it("aplica um tema valido, ignora invalido e nao lanca sem localStorage", () => {
    expect(executar(() => memoria({ [CHAVE_TEMA]: "bege" }))).toBe("bege");
    expect(executar(() => memoria({ [CHAVE_TEMA]: "<script>" }))).toBeUndefined();
    expect(executar(() => memoria())).toBeUndefined();
    expect(
      executar(() => {
        throw new Error("SecurityError");
      }),
    ).toBeUndefined();
    expect(executar(() => quebrado)).toBeUndefined();
  });

  it("e pequeno, sem import/export e sem URL externa", () => {
    expect(codigo.length).toBeLessThan(1500);
    expect(codigo).not.toMatch(/\b(import|export)\b/);
    expect(codigo).not.toMatch(/https?:\/\//);
  });
});
