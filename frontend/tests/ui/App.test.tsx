import { QueryClient } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { criarCliente, ErroApi } from "../../src/nucleo";
import { App } from "../../src/ui/app/App";
import { deveRetentar } from "../../src/ui/app/consultas";
import { violacoesAxe } from "./axe";

function renderizar() {
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<App cliente={criarCliente()} consultas={consultas} />);
}

describe("App (smoke)", () => {
  it("renderiza a pagina inicial (lazy) com h1 dentro de <main>", async () => {
    renderizar();
    const titulo = await screen.findByRole("heading", { level: 1, name: "Assistente financeiro" });
    expect(titulo.closest("main")).not.toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("nao tem violacoes de acessibilidade (axe)", async () => {
    document.documentElement.lang = "pt-BR";
    document.title = "Assistente financeiro";
    renderizar();
    await screen.findByRole("heading", { level: 1 });
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("politica de retentativa", () => {
  it("nao repete 4xx nem cancelamento; repete rede/5xx ate 2 vezes", () => {
    const e422 = new ErroApi({ status: 422, codigo: "validacao", mensagem: "x" });
    const e500 = new ErroApi({ status: 500, codigo: "http_500", mensagem: "x" });
    const cancelado = new ErroApi({ status: 0, codigo: "cancelado", mensagem: "x" });
    expect(deveRetentar(0, e422)).toBe(false);
    expect(deveRetentar(0, cancelado)).toBe(false);
    expect(deveRetentar(0, e500)).toBe(true);
    expect(deveRetentar(2, e500)).toBe(false);
  });

  it("408 e 429 sao transitorios: retenta", () => {
    for (const status of [408, 429]) {
      const erro = new ErroApi({ status, codigo: "http", mensagem: "x" });
      expect(deveRetentar(0, erro)).toBe(true);
      expect(deveRetentar(2, erro)).toBe(false);
    }
  });
});
