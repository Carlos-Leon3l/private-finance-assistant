/**
 * Tela Painel (RF-03) com API simulada (MSW). Todos os valores sao FALSOS, inventados.
 */
import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ArmazenamentoTema,
  CHAVE_TEMA,
  criarCliente,
  type Mes,
  type Resumo,
} from "../../../../src/nucleo";
import { App } from "../../../../src/ui/app/App";
import { violacoesAxe } from "../../axe";

// ------------------------------------------------------------ dados falsos

function mesFalso(mes: string, extra: Partial<Mes> = {}): Mes {
  return {
    mes,
    quantidade: 12,
    entradas: 500_000,
    saidas: 420_000,
    saldo_mes: 80_000,
    no_vermelho: false,
    primeira_data: `${mes}-01`,
    ultima_data: `${mes}-28`,
    ...extra,
  };
}

/** Mais recente primeiro (como a API): nov/26 parcial, out/26, buraco ago-set, jul/26, mar/24. */
const MESES: Mes[] = [
  mesFalso("2026-11", {
    entradas: 321_000,
    saidas: 398_440,
    saldo_mes: -77_440,
    no_vermelho: true,
    primeira_data: "2026-11-01",
    ultima_data: "2026-11-14",
  }),
  mesFalso("2026-10", { primeira_data: "2026-10-01", ultima_data: "2026-10-31" }),
  mesFalso("2026-07", { primeira_data: "2026-07-01", ultima_data: "2026-07-31" }),
  mesFalso("2024-03", { primeira_data: "2024-03-15", ultima_data: "2024-03-31" }),
];

function resumoFalso(mes: string, extra: Partial<Resumo> = {}): Resumo {
  const m = MESES.find((x) => x.mes === mes) ?? mesFalso(mes);
  return {
    mes,
    entradas: m.entradas,
    saidas: m.saidas,
    saldo_mes: m.saldo_mes,
    no_vermelho: m.no_vermelho,
    neutras: 0,
    por_categoria: [
      {
        categoria_id: 7,
        nome: "Mercado",
        tipo: "saida",
        total_centavos: 128_490,
        percentual: "32.25",
        quantidade: 9,
      },
      {
        categoria_id: 3,
        nome: "Moradia",
        tipo: "saida",
        total_centavos: 215_000,
        percentual: "53.96",
        quantidade: 1,
      },
      {
        categoria_id: 1,
        nome: "Salário",
        tipo: "entrada",
        total_centavos: 321_000,
        percentual: "100.00",
        quantidade: 1,
      },
    ],
    sem_categoria: { quantidade: 4, entradas: 0, saidas: 54_950 },
    possiveis_duplicatas: 2,
    saldos_informados: [],
    ...extra,
  };
}

// ------------------------------------------------------------ MSW

const servidor = setupServer();
const pedidosResumo: string[] = [];

function api(opcoes: { meses?: () => Response; resumo?: (mes: string) => Response } = {}) {
  servidor.use(
    http.get("*/api/v1/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 }),
    ),
    http.get("*/api/v1/meses", () => (opcoes.meses ? opcoes.meses() : HttpResponse.json(MESES))),
    http.get("*/api/v1/resumo", ({ request }) => {
      const mes = new URL(request.url).searchParams.get("mes") ?? "";
      pedidosResumo.push(mes);
      return opcoes.resumo ? opcoes.resumo(mes) : HttpResponse.json(resumoFalso(mes));
    }),
    // Fallbacks para navegacao entre rotas nos testes de atalhos/CTA:
    http.get("*/api/v1/categorias", () => HttpResponse.json([])),
    http.get("*/api/v1/transacoes", () =>
      HttpResponse.json({ itens: [], total: 0, pagina: 1, por_pagina: 50 }),
    ),
    http.get("*/api/v1/perfis", () => HttpResponse.json({ nomes: [] })),
    http.get("*/api/v1/contas", () => HttpResponse.json([])),
    http.get("*/api/v1/importacoes", () => HttpResponse.json([])),
    http.get("*/api/v1/tarefas", () => HttpResponse.json([])),
  );
}

const falhaServidor = () =>
  HttpResponse.json(
    { type: "urn:assistente:problema:erro_interno", status: 500 },
    { status: 500, headers: { "Content-Type": "application/problem+json" } },
  );

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  servidor.resetHandlers();
  pedidosResumo.length = 0;
  vi.useRealTimers();
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
});
afterAll(() => servidor.close());

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Painel";
  // "Hoje" = 20/11/2026: novembro e o mes em andamento.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 20, 12, 0, 0));
});

function memoria(tema?: string): ArmazenamentoTema {
  const valores: Record<string, string> = tema === undefined ? {} : { [CHAVE_TEMA]: tema };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

function abrir(caminho = "/", tema?: string) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Number.POSITIVE_INFINITY } },
  });
  return render(
    <App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(tema)} />,
  );
}

const totais = () => screen.findByRole("region", { name: "Totais do mês" });

async function esperarTotais() {
  const regiao = await totais();
  await waitFor(() => expect(regiao.getAttribute("aria-busy")).toBe("false"));
  return regiao;
}

// ------------------------------------------------------------ testes

describe("painel (RF-03)", () => {
  it("abre no mes mais recente COM movimento, com os valores do /resumo", async () => {
    api();
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const regiao = await esperarTotais();
    // Set: a casca tambem consulta o mes mais recente (contador "para revisar").
    expect(new Set(pedidosResumo)).toEqual(new Set(["2026-11"]));
    expect(screen.getByText("Novembro de 2026", { selector: "p" })).toBeTruthy();
    // Valores identicos aos do /resumo, formatados pelo nucleo.
    expect(within(regiao).getByText("-R$ 774,40")).toBeTruthy();
    expect(within(regiao).getByText("R$ 3.210,00")).toBeTruthy();
    expect(within(regiao).getByText("R$ 3.984,40")).toBeTruthy();
    expect(within(regiao).getByText("No vermelho")).toBeTruthy();
  });

  it("seletor lista so meses com movimento, mais recente primeiro, inclusive antigos", async () => {
    api();
    abrir();
    const seletor = await screen.findByRole("combobox", { name: "Mês" });
    const opcoes = within(seletor).getAllByRole("option");
    expect(opcoes.map((o) => o.getAttribute("value"))).toEqual([
      "2026-11",
      "2026-10",
      "2026-07",
      "2024-03",
    ]);
    expect(opcoes.map((o) => o.textContent)).toContain("Março de 2024");
    expect((seletor as HTMLSelectElement).value).toBe("2026-11");
  });

  it("mes corrente parcial: selo 'mes em andamento', periodo real e fim do historico", async () => {
    api();
    abrir();
    const selos = await screen.findByRole("list", { name: "Situação do mês" });
    expect(within(selos).getByText("Mês em andamento")).toBeTruthy();
    expect(within(selos).getByText("Fim do histórico importado")).toBeTruthy();
    expect(within(selos).queryByText("Início do histórico importado")).toBeNull();
    expect(screen.getByText("Mês parcial: movimentos de 01/11 a 14/11.")).toBeTruthy();
  });

  it("?mes= escolhe um mes antigo: inicio do historico, sem 'em andamento'", async () => {
    api();
    abrir("/?mes=2024-03");
    await screen.findByText("Março de 2024", { selector: "p" });
    await esperarTotais();
    expect(pedidosResumo).toContain("2024-03");
    const selos = screen.getByRole("list", { name: "Situação do mês" });
    expect(within(selos).getByText("Início do histórico importado")).toBeTruthy();
    expect(within(selos).queryByText("Mês em andamento")).toBeNull();
    expect(screen.getByText("Mês parcial: movimentos de 15/03 a 31/03.")).toBeTruthy();
  });

  it("mes do meio, inteiro e fora do mes corrente: sem selos", async () => {
    api();
    abrir("/?mes=2026-10");
    await screen.findByText("Outubro de 2026", { selector: "p" });
    expect(screen.queryByRole("list", { name: "Situação do mês" })).toBeNull();
    expect(screen.queryByText(/Mês parcial/)).toBeNull();
  });

  it.each([
    ["2026-13", "não é válido"],
    ["2025-01", "Não há movimentos"],
    ["lixo", "não é válido"],
  ])("?mes=%s cai no padrao sem quebrar", async (pedido, trecho) => {
    api();
    abrir(`/?mes=${pedido}`);
    await screen.findByText("Novembro de 2026", { selector: "p" });
    expect(screen.getByText(new RegExp(trecho))).toBeTruthy();
    await esperarTotais();
    // Set: a casca tambem consulta o mes mais recente (contador "para revisar").
    expect(new Set(pedidosResumo)).toEqual(new Set(["2026-11"]));
  });

  it("trocar o mes no seletor atualiza a URL e busca o /resumo do mes", async () => {
    api();
    abrir();
    const seletor = await screen.findByRole("combobox", { name: "Mês" });
    await esperarTotais();
    fireEvent.change(seletor, { target: { value: "2026-07" } });
    await screen.findByText("Julho de 2026", { selector: "p" });
    expect(new URLSearchParams(window.location.search).get("mes")).toBe("2026-07");
    await waitFor(() => expect(pedidosResumo).toContain("2026-07"));
  });

  it("gastos por categoria: barras ordenadas e tabela equivalente", async () => {
    api();
    abrir();
    const figura = await screen.findByRole("figure", { name: "Gastos por categoria" });
    const itens = within(within(figura).getByRole("list")).getAllByRole("listitem");
    expect(itens.map((i) => i.textContent?.split("R$")[0])).toEqual([
      "Moradia",
      "Mercado",
      "Sem categoria",
    ]);
    const tabela = within(figura).getByRole("table");
    expect(within(tabela).getByRole("rowheader", { name: "Moradia" })).toBeTruthy();
    expect(within(tabela).getByText("R$ 2.150,00")).toBeTruthy();
  });

  it("evolucao: lacunas explicitas 'sem extrato', nunca zero", async () => {
    api();
    abrir();
    const figura = await screen.findByRole("figure", { name: "Entradas e saídas por mês" });
    expect(within(figura).getByText(/9 meses sem extrato importado/)).toBeTruthy();
    const linhas = within(within(figura).getByRole("table")).getAllByRole("row").slice(1);
    // Janela de 12 meses ate nov/26 (dez/25 a nov/26); mar/24 fica fora, mas como ha
    // historico antes, dez/25 a jun/26 tambem sao lacunas reais.
    expect(linhas).toHaveLength(12);
    const porMes = Object.fromEntries(
      linhas.map((l) => [l.querySelector("th")?.textContent ?? "", l.textContent ?? ""]),
    );
    expect(porMes["dezembro de 2025"]).toContain("Sem extrato");
    expect(porMes["agosto de 2026"]).toContain("Sem extrato");
    expect(porMes["setembro de 2026"]).toContain("Sem extrato");
    expect(porMes["agosto de 2026"]).not.toContain("R$ 0,00");
    expect(porMes["novembro de 2026 (em andamento)"]).toContain("R$ 3.210,00");
    // Valores da evolucao = os de /meses.
    expect(porMes["outubro de 2026"]).toContain("R$ 5.000,00");
  });

  it("evolucao de um mes so", async () => {
    api({ meses: () => HttpResponse.json([mesFalso("2025-05")]) });
    abrir();
    const figura = await screen.findByRole("figure", { name: "Entradas e saídas por mês" });
    expect(within(figura).getByText("Só maio de 2025 importado até aqui.")).toBeTruthy();
    const selos = screen.getByRole("list", { name: "Situação do mês" });
    expect(within(selos).getByText("Início do histórico importado")).toBeTruthy();
    expect(within(selos).getByText("Fim do histórico importado")).toBeTruthy();
  });

  it("avisos de sem categoria e duplicatas levam a Transacoes filtradas", async () => {
    api();
    abrir();
    await esperarTotais();
    expect(
      screen.getByText(
        /4 transações ainda sem categoria em novembro de 2026 — parte delas pode ainda estar com a IA/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/2 possíveis duplicatas em novembro de 2026/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver todas do mês" }).getAttribute("href")).toBe(
      "/transacoes?mes=2026-11",
    );
    expect(screen.getByRole("link", { name: "Revisar pendentes" }).getAttribute("href")).toBe(
      "/transacoes?estado=pendente_revisao&mes=2026-11",
    );
    expect(
      screen.getByRole("link", { name: "Revisar possíveis duplicatas" }).getAttribute("href"),
    ).toBe("/transacoes?duplicatas=1&mes=2026-11");
    fireEvent.click(screen.getByRole("link", { name: "Revisar pendentes" }));
    await screen.findByRole("heading", { level: 1, name: "Transações" });
    expect(window.location.search).toBe("?estado=pendente_revisao&mes=2026-11");
  });

  it("sem pendencias: sem avisos", async () => {
    api({
      resumo: (mes) =>
        HttpResponse.json(
          resumoFalso(mes, {
            possiveis_duplicatas: 0,
            sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
          }),
        ),
    });
    abrir();
    await esperarTotais();
    expect(screen.queryByRole("link", { name: "Revisar pendentes" })).toBeNull();
    expect(screen.queryByText(/duplicata/)).toBeNull();
  });

  it("mes so com neutras: cartoes zerados + nota", async () => {
    api({
      resumo: (mes) =>
        HttpResponse.json({
          ...resumoFalso(mes),
          entradas: 0,
          saidas: 0,
          saldo_mes: 0,
          no_vermelho: false,
          neutras: -100_000,
          por_categoria: [
            {
              categoria_id: 9,
              nome: "Transferência",
              tipo: "neutra",
              total_centavos: -100_000,
              percentual: null,
              quantidade: 2,
            },
          ],
          sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
          possiveis_duplicatas: 0,
        } satisfies Resumo),
    });
    abrir();
    await esperarTotais();
    expect(screen.getByText(/Só movimentações neutras neste mês/)).toBeTruthy();
    expect(screen.getAllByText("R$ 0,00")).toHaveLength(3);
    expect(screen.getByText("Nenhum gasto em novembro de 2026.")).toBeTruthy();
  });

  it("sem nenhuma importacao: estado vazio com CTA 'Importar primeiro extrato'", async () => {
    api({ meses: () => HttpResponse.json([]) });
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Importe seu primeiro extrato" });
    const cta = screen.getByRole("link", { name: "Importar primeiro extrato" });
    expect(cta.getAttribute("href")).toBe("/importar");
    expect(pedidosResumo).toEqual([]);
    fireEvent.click(cta);
    await screen.findByRole("heading", { level: 1, name: "Importar" });
  });

  it("carregando: skeleton com aviso para leitor de tela", async () => {
    api();
    servidor.use(http.get("*/api/v1/meses", () => new Promise<Response>(() => undefined)));
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(screen.getByText("Carregando o painel")).toBeTruthy();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("erro em /meses: mensagem e tentar de novo", async () => {
    let falhar = true;
    api({ meses: () => (falhar ? falhaServidor() : HttpResponse.json(MESES)) });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(within(alerta).getByText(/Erro interno no assistente/)).toBeTruthy();
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("combobox", { name: "Mês" });
  });

  it("erro so no /resumo: evolucao continua visivel (blocos isolados)", async () => {
    let falhar = true;
    api({ resumo: (mes) => (falhar ? falhaServidor() : HttpResponse.json(resumoFalso(mes))) });
    abrir();
    const regiao = await totais();
    const alerta = await within(regiao).findByRole("alert");
    expect(screen.getByRole("figure", { name: "Entradas e saídas por mês" })).toBeTruthy();
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await within(regiao).findByText("-R$ 774,40");
  });

  it.each(["claro", "escuro", "bege"])(
    "sem violacoes de acessibilidade (tema %s)",
    async (tema) => {
      api();
      abrir("/", tema);
      await esperarTotais();
      await screen.findByRole("figure", { name: "Gastos por categoria" });
      expect(document.documentElement.dataset.tema).toBe(tema);
      expect(await violacoesAxe()).toEqual([]);
    },
  );

  it("sem violacoes de acessibilidade no estado vazio", async () => {
    api({ meses: () => HttpResponse.json([]) });
    abrir();
    await screen.findByRole("link", { name: "Importar primeiro extrato" });
    expect(await violacoesAxe()).toEqual([]);
  });
});
