import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ArmazenamentoTema,
  CHAVE_MENU,
  CHAVE_TEMA,
  criarCliente,
  ErroApi,
} from "../../src/nucleo";
import { App, criarRotas, mapearSaude, type PropsApp } from "../../src/ui/app/App";
import { deveRetentar } from "../../src/ui/app/consultas";
import { ErroDaApp, ehFalhaDeCarregamento } from "../../src/ui/app/ErroDaApp";
import { violacoesAxe } from "./axe";
import { clienteComSessao } from "./cliente-teste";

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
    <App
      cliente={clienteComSessao()}
      consultas={consultas}
      armazenamentoTema={memoria()}
      {...extra}
    />,
  );
}

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Assistente financeiro";
});

afterEach(() => {
  delete document.documentElement.dataset.tema;
  delete document.documentElement.dataset.menu;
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
    ["/mercado", "Mercado"],
  ])("rota %s abre a tela %s e marca o destino atual", async (caminho, nome) => {
    renderizar(caminho);
    await screen.findByRole("heading", { level: 1, name: nome });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    // So os destinos (a lista); o bloco "Situacao" tem o link "Importar extrato" fora dela.
    const links = within(within(nav).getByRole("list")).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Painel",
      "Transações",
      "Mercado",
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

  it("sem prop fixa, busca /api/v1/saude e atualiza o indicador no cabecalho", async () => {
    const fetchFalso: typeof fetch = async (entrada) => {
      const url = typeof entrada === "string" ? entrada : entrada.toString();
      if (url.includes("/api/v1/saude")) {
        return new Response(JSON.stringify({ banco: "ok", ia: "online", tarefas_pendentes: 2 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    renderizar("/", { cliente: criarCliente({ fetch: fetchFalso }) });
    expect(await screen.findByText("IA pronta · 2 na fila")).toBeTruthy();
    expect(mapearSaude(undefined, true, false)).toEqual({
      ia: "desconhecida",
      pendentes: 0,
      estado: "carregando",
    });
    expect(
      mapearSaude({ banco: "erro", ia: "online", tarefas_pendentes: 0 }, false, false),
    ).toEqual({ ia: "desconhecida", pendentes: 0, estado: "erro" });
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

describe("menu lateral retratil (PC)", () => {
  const botaoMenu = () => screen.getByRole("button", { name: "Menu lateral" });

  it("botao no pe da navegacao alterna aria-expanded, data-menu e grava a preferencia", async () => {
    const armazenamento = memoria();
    renderizar("/", { armazenamentoTema: armazenamento });
    await screen.findByRole("heading", { level: 1 });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    const botao = within(nav).getByRole("button", { name: "Menu lateral" });
    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const controlado = document.getElementById(botao.getAttribute("aria-controls") ?? "");
    expect(controlado?.tagName).toBe("UL");
    expect(nav.contains(controlado)).toBe(true);
    expect(document.documentElement.dataset.menu).toBe("expandido");

    fireEvent.click(botao);
    expect(botaoMenu().getAttribute("aria-expanded")).toBe("false");
    // Nome fixo: o estado e anunciado so por aria-expanded.
    expect(botaoMenu().textContent).toBe("Menu lateral");
    expect(document.documentElement.dataset.menu).toBe("recolhido");
    expect(armazenamento.valores).toEqual({ [CHAVE_MENU]: "recolhido" });
    // Recolhido, cada link continua com o nome acessivel (o rotulo vira dica visual).
    // So os destinos (a lista); o bloco "Situacao" tem o link "Importar extrato" fora dela.
    const links = within(within(nav).getByRole("list")).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Painel",
      "Transações",
      "Mercado",
      "Importar",
      "Categorias",
    ]);
    expect(screen.getByRole("link", { name: "Importar" })).toBeTruthy();

    fireEvent.click(botaoMenu());
    expect(botaoMenu().getAttribute("aria-expanded")).toBe("true");
    expect(document.documentElement.dataset.menu).toBe("expandido");
    expect(armazenamento.valores).toEqual({ [CHAVE_MENU]: "expandido" });
  });

  it("le a preferencia inicial", async () => {
    renderizar("/", { armazenamentoMenu: memoria({ [CHAVE_MENU]: "recolhido" }) });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.menu).toBe("recolhido");
    expect(botaoMenu().getAttribute("aria-expanded")).toBe("false");
  });

  it("valor invalido salvo vira expandido", async () => {
    renderizar("/", { armazenamentoMenu: memoria({ [CHAVE_MENU]: "aberto" }) });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.menu).toBe("expandido");
  });

  it("tolera armazenamento que lanca (le padrao e alterna sem quebrar)", async () => {
    const quebrado: ArmazenamentoTema = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    renderizar("/", { armazenamentoMenu: quebrado });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.menu).toBe("expandido");
    fireEvent.click(botaoMenu());
    expect(document.documentElement.dataset.menu).toBe("recolhido");
    expect(botaoMenu().getAttribute("aria-expanded")).toBe("false");
  });

  it("funciona sem armazenamento (modo privado)", async () => {
    renderizar("/", { armazenamentoMenu: null });
    await screen.findByRole("heading", { level: 1 });
    fireEvent.click(botaoMenu());
    expect(document.documentElement.dataset.menu).toBe("recolhido");
  });

  it("acompanha a mudanca feita em outra aba, inclusive armazenamento limpo", async () => {
    renderizar("/", {
      armazenamentoTema: memoria({ [CHAVE_TEMA]: "bege", [CHAVE_MENU]: "recolhido" }),
    });
    await screen.findByRole("heading", { level: 1 });
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_MENU, newValue: "expandido" }));
    });
    expect(document.documentElement.dataset.menu).toBe("expandido");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: CHAVE_MENU, newValue: "recolhido" }));
    });
    expect(document.documentElement.dataset.menu).toBe("recolhido");
    // localStorage.clear() em outra aba chega com key === null: tudo volta ao padrao.
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(document.documentElement.dataset.menu).toBe("expandido");
    expect(document.documentElement.dataset.tema).toBe("sistema");
  });

  it("Esc esconde a dica do item focado; ela volta ao focar outro item", async () => {
    renderizar("/", { armazenamentoMenu: memoria({ [CHAVE_MENU]: "recolhido" }) });
    await screen.findByRole("heading", { level: 1 });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    const importar = within(nav).getByRole("link", { name: "Importar" });
    fireEvent.focus(importar);
    expect(nav.hasAttribute("data-dica")).toBe(false);
    fireEvent.keyDown(importar, { key: "Escape" });
    expect(nav.getAttribute("data-dica")).toBe("oculta");
    // Mesmo item (mouse passando por dentro dele): continua oculta.
    fireEvent.pointerOver(importar);
    expect(nav.getAttribute("data-dica")).toBe("oculta");
    // Sair da navegacao reseta a dica oculta ate para o mesmo item.
    fireEvent.pointerLeave(nav);
    expect(nav.hasAttribute("data-dica")).toBe(false);
    fireEvent.keyDown(importar, { key: "Escape" });
    expect(nav.getAttribute("data-dica")).toBe("oculta");
    fireEvent.focus(within(nav).getByRole("link", { name: "Categorias" }));
    expect(nav.hasAttribute("data-dica")).toBe(false);
    // Expandido, Esc nao mexe em nada.
    fireEvent.click(botaoMenu());
    fireEvent.keyDown(importar, { key: "Escape" });
    expect(nav.hasAttribute("data-dica")).toBe(false);
  });

  it("navega com o menu recolhido", async () => {
    renderizar("/", { armazenamentoMenu: memoria({ [CHAVE_MENU]: "recolhido" }) });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    fireEvent.click(screen.getByRole("link", { name: "Categorias" }));
    await screen.findByRole("heading", { level: 1, name: "Categorias" });
    expect(window.location.pathname).toBe("/categorias");
  });

  it.each(["claro", "escuro"])("sem violacoes (axe) com o menu recolhido, tema %s", async (t) => {
    renderizar("/", {
      armazenamentoTema: memoria({ [CHAVE_TEMA]: t, [CHAVE_MENU]: "recolhido" }),
    });
    await screen.findByRole("heading", { level: 1 });
    expect(document.documentElement.dataset.menu).toBe("recolhido");
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("ciclo de vida do roteador", () => {
  function contarPopstate() {
    const adicionar = vi.spyOn(window, "addEventListener");
    const remover = vi.spyOn(window, "removeEventListener");
    const conta = (spy: typeof adicionar) =>
      spy.mock.calls.filter(([tipo]) => tipo === "popstate").length;
    return { adicionados: () => conta(adicionar), removidos: () => conta(remover) };
  }

  it("descarta o roteador ao desmontar (solta o popstate)", async () => {
    const popstate = contarPopstate();
    const { unmount } = renderizar();
    await screen.findByRole("heading", { level: 1 });
    expect(popstate.adicionados()).toBe(1);
    expect(popstate.removidos()).toBe(0);
    unmount();
    expect(popstate.removidos()).toBe(1);
  });

  it("em StrictMode descarta o roteador extra e segue navegando com o que ficou", async () => {
    const popstate = contarPopstate();
    window.history.pushState({}, "", "/");
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { unmount } = render(
      <StrictMode>
        <App cliente={clienteComSessao()} consultas={consultas} armazenamentoTema={memoria()} />
      </StrictMode>,
    );
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(popstate.adicionados() - popstate.removidos()).toBe(1);
    fireEvent.click(screen.getByRole("link", { name: "Importar" }));
    await screen.findByRole("heading", { level: 1, name: "Importar" });
    unmount();
    expect(popstate.adicionados()).toBe(popstate.removidos());
  });
});

function Quebra(): never {
  throw new Error("falha de teste");
}

function QuebraCarregamento(): never {
  throw new TypeError("Failed to fetch dynamically imported module: /assets/painel-x.js");
}

describe("pagina de erro da rota raiz", () => {
  function montarComErro(Componente: () => never) {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const roteador = createMemoryRouter([
      { path: "/", element: <Componente />, errorElement: <ErroDaApp /> },
    ]);
    return render(<RouterProvider router={roteador} />);
  }

  it("a rota raiz da app tem errorElement", () => {
    const [raiz] = criarRotas();
    expect(raiz?.errorElement).toBeTruthy();
  });

  it("erro de render mostra mensagem em portugues, recarregar e voltar ao painel", async () => {
    montarComErro(Quebra);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Algo deu errado nesta tela" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recarregar a página" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Voltar ao painel" }).getAttribute("href")).toBe("/");
    expect(document.body.textContent).not.toMatch(/Unexpected Application Error|falha de teste/);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("falha ao carregar um pedaco do site sugere recarregar", async () => {
    montarComErro(QuebraCarregamento);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Não consegui abrir esta tela" }),
    ).toBeTruthy();
    expect(screen.getByText(/Recarregar a página costuma resolver/)).toBeTruthy();
  });

  it("classifica falhas de carregamento", () => {
    expect(ehFalhaDeCarregamento(new Error("Importing a module script failed."))).toBe(true);
    const chunk = Object.assign(new Error("x"), { name: "ChunkLoadError" });
    expect(ehFalhaDeCarregamento(chunk)).toBe(true);
    expect(ehFalhaDeCarregamento(new Error("undefined is not a function"))).toBe(false);
    expect(ehFalhaDeCarregamento("texto")).toBe(false);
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
