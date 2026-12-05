import { afterEach, describe, expect, it } from "vitest";
import { direcaoEntre, indiceDaAba, marcarDirecaoPagina } from "../../src/ui/app/direcaoPagina";

const ABAS = ["/", "/transacoes", "/mercado", "/importar", "/categorias"];

describe("direcaoPagina", () => {
  afterEach(() => {
    delete document.documentElement.dataset.direcaoPagina;
  });

  it("acha a aba pelo caminho; '/' so casa exato", () => {
    expect(indiceDaAba(ABAS, "/")).toBe(0);
    expect(indiceDaAba(ABAS, "/transacoes")).toBe(1);
    expect(indiceDaAba(ABAS, "/mercado/qualquer")).toBe(2);
    expect(indiceDaAba(ABAS, "/mercadox")).toBe(-1);
    expect(indiceDaAba(ABAS, "/estranho")).toBe(-1);
  });

  it("aba mais a direita avanca; anterior volta", () => {
    expect(direcaoEntre(ABAS, "/", "/mercado")).toBe("avancar");
    expect(direcaoEntre(ABAS, "/categorias", "/transacoes")).toBe("voltar");
    expect(direcaoEntre(ABAS, "/mercado", "/")).toBe("voltar");
  });

  it("mesma aba ou caminho desconhecido avanca (padrao)", () => {
    expect(direcaoEntre(ABAS, "/mercado", "/mercado")).toBe("avancar");
    expect(direcaoEntre(ABAS, "/estranho", "/")).toBe("avancar");
  });

  it("marca a direcao no <html>", () => {
    marcarDirecaoPagina("voltar");
    expect(document.documentElement.dataset.direcaoPagina).toBe("voltar");
  });
});
