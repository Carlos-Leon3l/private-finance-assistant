import { QueryClient } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type ArmazenamentoTema, CHAVE_MENU, criarCliente } from "../../src/nucleo";
import { App } from "../../src/ui/app/App";
import { violacoesAxe } from "./axe";

function memoria(inicial: Record<string, string> = {}): ArmazenamentoTema {
  const valores = { ...inicial };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Rota = () => Response | Promise<Response>;

/** Fetch falso: a primeira rota cujo trecho esta na URL responde; o resto devolve []. */
function fetchComRotas(rotas: Record<string, Rota>): typeof fetch {
  const todas: Record<string, Rota> = {
    "/resumo": RESUMO_VAZIO,
    "/analise": ANALISE_VAZIA,
    ...rotas,
  };
  return async (entrada) => {
    const url = typeof entrada === "string" ? entrada : entrada.toString();
    for (const [trecho, responder] of Object.entries(todas)) {
      if (url.includes(trecho)) {
        return responder();
      }
    }
    return json([]);
  };
}

// O painel (rota inicial) exige o formato do /resumo: sem ele a tela inteira cai.
function resumo(quantidade: number): Response {
  return json({
    mes: "2026-11",
    entradas: 0,
    saidas: 0,
    neutras: 0,
    saldo_mes: 0,
    no_vermelho: false,
    possiveis_duplicatas: 0,
    por_categoria: [],
    saldos_informados: [],
    sem_categoria: { quantidade, entradas: 0, saidas: 0 },
  });
}
const RESUMO_VAZIO: Rota = () => resumo(0);
// Idem para o /analise (cubo do painel): formato valido, sem lancamentos.
const ANALISE_VAZIA: Rota = () =>
  json({
    de: "2026-11-01",
    ate: "2026-11-30",
    meses: [],
    categorias: [],
    celulas: [],
    sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
    totais: {
      entradas: 0,
      saidas: 0,
      saldo: 0,
      investido: { aplicado: 0, resgatado: 0, liquido: 0 },
    },
    comparativo: null,
    orcamentos: [],
    insights: [],
  });
const SAUDE_OK: Rota = () => json({ banco: "ok", ia: "online", tarefas_pendentes: 0 });
const MESES: Rota = () =>
  json([
    {
      mes: "2024-12",
      entradas: 0,
      saidas: 0,
      saldo_mes: 0,
      no_vermelho: false,
      quantidade: 1,
      primeira_data: "2024-12-01",
      ultima_data: "2024-12-31",
    },
    {
      mes: "2026-11",
      entradas: 0,
      saidas: 0,
      saldo_mes: 0,
      no_vermelho: false,
      quantidade: 1,
      primeira_data: "2026-11-01",
      ultima_data: "2026-11-30",
    },
  ]);
const IMPORTACOES: Rota = () => json([{ id: 1, criada_em: "2026-11-30T12:00:00", conta_id: 1 }]);
const RESUMO_COM_PENDENCIAS: Rota = () => resumo(7);

function renderizar(rotas: Record<string, Rota>, opcoes: { caminho?: string; menu?: string } = {}) {
  window.history.pushState({}, "", opcoes.caminho ?? "/");
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const armazenamentoMenu = memoria(opcoes.menu ? { [CHAVE_MENU]: opcoes.menu } : {});
  return render(
    <App
      cliente={criarCliente({ fetch: fetchComRotas(rotas) })}
      consultas={consultas}
      armazenamentoTema={memoria()}
      armazenamentoMenu={armazenamentoMenu}
    />,
  );
}

function situacao(): HTMLElement {
  return screen.getByRole("region", { name: "Situação do sistema" });
}

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Assistente financeiro";
});

afterEach(() => {
  delete document.documentElement.dataset.menu;
  window.history.pushState({}, "", "/");
});

describe("bloco Situacao da barra lateral", () => {
  it("mostra IA, fila, ultimo extrato e historico a partir de /saude, /importacoes e /meses", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      "/importacoes": IMPORTACOES,
      "/meses": MESES,
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const bloco = await within(situacao()).findByText("dez 24 – nov 26");
    expect(bloco).toBeTruthy();
    const area = within(situacao());
    expect(area.getByText("pronta")).toBeTruthy();
    expect(area.getByText("vazia")).toBeTruthy();
    expect(area.getByText("30 nov")).toBeTruthy();
    expect(area.getByRole("link", { name: "Importar extrato" }).getAttribute("href")).toBe(
      "/importar",
    );
  });

  it("carregando: mostra reticencias e nao quebra a casca", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      "/importacoes": () => new Promise<Response>(() => {}),
      "/meses": () => new Promise<Response>(() => {}),
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(within(situacao()).getAllByText("…").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("navigation", { name: "Principal" })).toBeTruthy();
  });

  it("erro em /meses e /importacoes: mostra indisponivel e segue com os destinos", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      // 404 (erro do cliente): a app nao tenta de novo, entao o erro aparece ja.
      "/importacoes": () => json({ detail: "falha" }, 404),
      "/meses": () => json({ detail: "falha" }, 404),
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(await within(situacao()).findAllByText("indisponível")).toHaveLength(2);
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(within(nav).getByRole("list")).getAllByRole("link")).toHaveLength(5);
  });

  it("recolhida: some o bloco e fica so um ponto com o resumo acessivel", async () => {
    renderizar(
      { "/saude": SAUDE_OK, "/importacoes": IMPORTACOES, "/meses": MESES },
      { menu: "recolhido" },
    );
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(screen.queryByRole("region", { name: "Situação do sistema" })).toBeNull();
    expect(
      await screen.findByRole("img", { name: "Situação: IA local pronta, fila vazia" }),
    ).toBeTruthy();
  });

  it("sem violacoes de acessibilidade (axe) com o bloco e o contador", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      "/importacoes": IMPORTACOES,
      "/meses": MESES,
      "/resumo": RESUMO_COM_PENDENCIAS,
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    await within(situacao()).findByText("dez 24 – nov 26");
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("contador no destino Transacoes", () => {
  it("mostra a quantidade sem categoria do mes mais recente com rotulo acessivel", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      "/meses": MESES,
      "/resumo": RESUMO_COM_PENDENCIAS,
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    const transacoes = await within(nav).findByRole("link", { name: /Transações.*7 para revisar/ });
    expect(transacoes.getAttribute("href")).toBe("/transacoes");
  });

  it("some quando nao ha nada para revisar", async () => {
    renderizar({
      "/saude": SAUDE_OK,
      "/meses": MESES,
      "/resumo": RESUMO_VAZIO,
    });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).queryByText(/para revisar/)).toBeNull();
    expect(within(nav).getByRole("link", { name: "Transações" })).toBeTruthy();
  });

  it("some sem dados de /meses", async () => {
    renderizar({ "/saude": SAUDE_OK, "/meses": () => json([]) });
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const nav = screen.getByRole("navigation", { name: "Principal" });
    expect(within(nav).queryByText(/para revisar/)).toBeNull();
  });
});
