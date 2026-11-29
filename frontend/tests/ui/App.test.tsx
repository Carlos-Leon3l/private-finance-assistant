import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type ArmazenamentoTema, CHAVE_TEMA, criarCliente, ErroApi } from "../../src/nucleo";
import { App, type PropsApp } from "../../src/ui/app/App";
import { deveRetentar } from "../../src/ui/app/consultas";
import { violacoesAxe } from "./axe";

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

function renderizar(caminho = "/", extra: Partial<PropsApp> = {}) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria()} {...extra} />,
  );
}

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Assistente financeiro";
});

afterEach(() => {
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
});

describe("casca (RF-02)", () => {
  it("renderiza o painel (lazy) com um unico <main> e <nav> rotulada", async () => {
    renderizar();
    const titulo = await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(titulo.closest("main")).not.toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("navigation", { name: "Principal" })).toBeTruthy();
  });

  it.each([
    ["/", "Painel"],
    ["/transacoes", "Transações"],
    ["/importar", "Importar"],
    ["/categorias", "Categorias"],
  ])("rota %s abre a tela %s e marca o destino atual", async (caminho, nome) => {
    renderizar(caminho);
    await screen.findByRole("heading", { level: 1, name: nome });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Painel",
      "Transações",
      "Importar",
      "Categorias",
    ]);
    const atual = links.filter((l) => l.getAttribute("aria-current") === "page");
    expect(atual.map((l) => l.textContent)).toEqual([nome]);
  });

  it("rota desconhecida mostra pagina nao encontrada dentro da casca", async () => {
    renderizar("/nao-existe");
    await screen.findByRole("heading", { level: 1, name: "Página não encontrada" });
    expect(screen.getByRole("navigation", { name: "Principal" })).toBeTruthy();
  });

  it("navega pela barra sem recarregar", async () => {
    renderizar();
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    fireEvent.click(screen.getByRole("link", { name: "Importar" }));
    await screen.findByRole("heading", { level: 1, name: "Importar" });
    expect(window.location.pathname).toBe("/importar");
  });

  it("tem link para pular ao conteudo e indicador de saude com texto", async () => {
    renderizar("/", { saude: { ia: "offline", pendentes: 3, estado: "ok" } });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByRole("link", { name: "Pular para o conteúdo" }).getAttribute("href")).toBe(
      "#conteudo",
    );
    expect(screen.getByText("IA offline · 3 na fila")).toBeTruthy();
  });

  it("seletor de tema no cabecalho aplica data-tema e grava a preferencia", async () => {
    const armazenamento = memoria();
    renderizar("/", { armazenamentoTema: armazenamento });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.tema).toBe("sistema");

    const botaoTema = screen.getByRole("button", { name: "Tema" });
    botaoTema.focus();
    fireEvent.click(botaoTema);
    const folha = screen.getByRole("dialog", { name: "Aparência" });
    // Foco vai para dentro da folha (1o focavel: o botao Fechar).
    expect(folha.contains(document.activeElement)).toBe(true);
    fireEvent.click(within(folha).getByRole("radio", { name: /Bege/ }));
    expect(document.documentElement.dataset.tema).toBe("bege");
    expect(armazenamento.valores).toEqual({ [CHAVE_TEMA]: "bege" });

    fireEvent.keyDown(folha, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Tema" }));
  });

  it("casca monta a regiao viva dos toasts vazia (para anunciar o que entrar depois)", async () => {
    renderizar();
    await screen.findByRole("heading", { level: 1 });
    const regioes = Array.from(document.querySelectorAll('[role="status"][aria-live="polite"]'));
    expect(regioes.some((r) => r.textContent === "")).toBe(true);
  });

  it("acompanha a troca de tema feita em outra aba (evento storage)", async () => {
    renderizar("/", { armazenamentoTema: memoria({ [CHAVE_TEMA]: "claro" }) });
    await screen.findByRole("heading", { level: 1 });
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_TEMA, newValue: "bege" }));
    });
    expect(document.documentElement.dataset.tema).toBe("bege");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "outra", newValue: "escuro" }));
    });
    expect(document.documentElement.dataset.tema).toBe("bege");
  });

  it("so promete salvar quando o armazenamento funciona", async () => {
    renderizar("/", { armazenamentoTema: null });
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Tema" }));
    expect(screen.getByText(/não deixa salvar/)).toBeTruthy();
    expect(screen.queryByText("A escolha fica salva neste navegador.")).toBeNull();
  });

  it("le a preferencia salva e funciona sem localStorage (modo privado)", async () => {
    renderizar("/", { armazenamentoTema: memoria({ [CHAVE_TEMA]: "escuro" }) });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.tema).toBe("escuro");
  });

  it("sem armazenamento segue o sistema e nao quebra ao trocar", async () => {
    renderizar("/", { armazenamentoTema: null });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.tema).toBe("sistema");
    fireEvent.click(screen.getByRole("button", { name: "Tema" }));
    fireEvent.click(screen.getByRole("radio", { name: /Escuro/ }));
    expect(document.documentElement.dataset.tema).toBe("escuro");
  });

  it.each(["claro", "escuro", "bege"])(
    "sem violacoes de acessibilidade (axe), tema %s",
    async (t) => {
      renderizar("/", { armazenamentoTema: memoria({ [CHAVE_TEMA]: t }) });
      await screen.findByRole("heading", { level: 1 });
      expect(document.documentElement.dataset.tema).toBe(t);
      expect(await violacoesAxe()).toEqual([]);
    },
  );

  it("sem violacoes com a folha de tema aberta", async () => {
    renderizar();
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Tema" }));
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
