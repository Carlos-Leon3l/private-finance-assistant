import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type ArmazenamentoTema, CHAVE_TEMA } from "../../src/nucleo";
import { App } from "../../src/ui/app/App";
import { violacoesAxe } from "./axe";
import { clienteComSessao } from "./cliente-teste";

function memoria(tema?: string): ArmazenamentoTema {
  const valores: Record<string, string> = tema === undefined ? {} : { [CHAVE_TEMA]: tema };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

async function abrirPrancha(tema?: string) {
  window.history.pushState({}, "", "/estilo");
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <App cliente={clienteComSessao()} consultas={consultas} armazenamentoTema={memoria(tema)} />,
  );
  return screen.findByRole("heading", { level: 1, name: "Sóbrio por fora, painel por dentro" });
}

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Prancha de estilo";
});

afterEach(() => {
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
});

describe("prancha /estilo (dev)", () => {
  it("mostra tipografia, paletas dos 3 temas, componentes e os graficos", async () => {
    await abrirPrancha();
    for (const secao of [
      "Tipografia",
      "Paleta dos três temas",
      "Cartões de métrica",
      "Gráficos (valores falsos)",
      "Botões",
      "Campos",
      "Estados",
      "Movimento e menu",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name: secao })).toBeTruthy();
    }
    const paleta = screen.getByRole("region", { name: "Paleta dos três temas" });
    const paineis = paleta.querySelectorAll("[data-tema]");
    expect([...paineis].map((p) => p.getAttribute("data-tema"))).toEqual([
      "claro",
      "escuro",
      "bege",
    ]);
    expect(screen.getAllByRole("figure")).toHaveLength(4);
    expect(screen.getAllByText(/Newsreader/, { selector: "p" }).length).toBeGreaterThan(0);
  });

  it("grafico mensal mostra a lacuna como 'sem extrato', nunca como zero", async () => {
    await abrirPrancha();
    const figura = screen.getByRole("figure", { name: /Entradas e saídas por mês/ });
    const tabela = within(figura).getByRole("table");
    const linhaAgosto = within(tabela).getByRole("row", { name: /agosto de 2026/ });
    expect(within(linhaAgosto).getByText("Sem extrato")).toBeTruthy();
    expect(linhaAgosto.textContent).not.toContain("R$ 0,00");
    expect(within(figura).getByText("Sem extrato", { selector: "li" })).toBeTruthy();
  });

  it("botao 'Alternar tema' percorre os temas", async () => {
    await abrirPrancha("claro");
    expect(document.documentElement.dataset.tema).toBe("claro");
    fireEvent.click(screen.getByRole("button", { name: "Alternar tema" }));
    expect(document.documentElement.dataset.tema).toBe("escuro");
    fireEvent.click(screen.getByRole("button", { name: "Alternar tema" }));
    expect(document.documentElement.dataset.tema).toBe("bege");
  });

  it.each(["claro", "escuro", "bege"])(
    "sem violacoes de acessibilidade (axe), tema %s",
    async (t) => {
      await abrirPrancha(t);
      expect(document.documentElement.dataset.tema).toBe(t);
      expect(await violacoesAxe()).toEqual([]);
    },
  );

  it("sem violacoes com folha, dialogo, aviso flutuante e offline abertos", async () => {
    await abrirPrancha();
    fireEvent.click(screen.getByRole("button", { name: "Simular offline" }));
    // A regiao viva dos toasts ja existe (vazia) antes do aviso entrar nela.
    const regiao = document.querySelector('[role="status"][aria-live="polite"]:empty');
    expect(regiao).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar aviso" }));
    expect(regiao?.textContent).toContain("Extrato importado: 128 transações.");
    fireEvent.click(screen.getByRole("button", { name: "Abrir folha" }));
    expect(screen.getByRole("dialog", { name: "Corrigir categoria" })).toBeTruthy();
    expect(await violacoesAxe()).toEqual([]);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "Excluir regra…" }));
    const dialogo = screen.getByRole("alertdialog", { name: /Excluir a regra/ });
    expect(document.activeElement?.textContent).toBe("Cancelar");
    expect(await violacoesAxe()).toEqual([]);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Saindo: ainda no DOM (inerte) ate o fim da animacao; ai desmonta.
    expect(dialogo.isConnected).toBe(true);
    fireEvent.animationEnd(dialogo);
    expect(dialogo.isConnected).toBe(false);
    expect(await violacoesAxe()).toEqual([]);
  });
});
