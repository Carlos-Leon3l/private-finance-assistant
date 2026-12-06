/**
 * Painel interativo (RF-05) com API simulada (MSW). Todos os valores sao FALSOS, inventados.
 * O servidor falso monta o cubo de `/analise`; o que o teste confere e que a tela SELECIONA
 * esses numeros (nunca soma) e que clicar em filtros nao faz requisicao nova.
 */
import { QueryClient } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type Analise,
  type ArmazenamentoTema,
  type Categoria,
  CHAVE_TEMA,
  criarCliente,
  type Mes,
  type Resumo,
} from "../../../../src/nucleo";
import { indiceMes, lerMes, mesDoIndice } from "../../../../src/nucleo/dominio/meses";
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

const POR_MES = new Map(MESES.map((m) => [m.mes, m]));
const MERCADO_POR_MES: Record<string, number> = {
  "2026-11": 128_490,
  "2026-10": 90_000,
  "2026-07": 70_000,
  "2024-03": 40_000,
};

function categoria(id: number, nome: string, tipo: Categoria["tipo"] = "saida"): Categoria {
  return { id, nome, tipo, ativa: true, padrao: false, protegida: false, investimento: false };
}
const CATEGORIAS: Categoria[] = [
  categoria(7, "Mercado"),
  categoria(4, "Restaurantes"),
  categoria(3, "Moradia"),
];

function mesesDo(de: string, ate: string): string[] {
  const a = lerMes(de.slice(0, 7));
  const b = lerMes(ate.slice(0, 7));
  if (a === null || b === null) {
    return [];
  }
  const saida: string[] = [];
  for (let i = indiceMes(a); i <= indiceMes(b); i++) {
    saida.push(mesDoIndice(i));
  }
  return saida;
}

interface OpcoesCubo {
  readonly vazio?: boolean;
}

/** Cubo falso: totais de um unico mes = a linha do mes; varios meses = numeros "esquisitos". */
function analiseFalsa(de: string, ate: string, opcoes: OpcoesCubo = {}): Analise {
  const lista = mesesDo(de, ate);
  const meses = lista.map((mes) => {
    const d = opcoes.vazio === true ? undefined : POR_MES.get(mes);
    return d === undefined
      ? {
          mes,
          entradas: 0,
          saidas: 0,
          saldo: 0,
          neutras: 0,
          investido_liquido: 0,
          quantidade: 0,
          parcial: false,
          sem_extrato: true,
        }
      : {
          mes,
          entradas: d.entradas,
          saidas: d.saidas,
          saldo: d.saldo_mes,
          neutras: 0,
          investido_liquido: 12_345,
          quantidade: d.quantidade,
          parcial: mes === "2026-11" || mes === "2024-03",
          sem_extrato: false,
        };
  });
  const comDados = meses.filter((m) => !m.sem_extrato);
  const celulas = comDados.flatMap((m) => [
    {
      mes: m.mes,
      categoria_id: 7,
      tipo: "saida" as const,
      total_centavos: MERCADO_POR_MES[m.mes] ?? 1,
      quantidade: 5,
    },
    {
      mes: m.mes,
      categoria_id: 4,
      tipo: "saida" as const,
      total_centavos: 30_000,
      quantidade: 2,
    },
    ...(m.mes === "2026-11"
      ? [
          {
            mes: m.mes,
            categoria_id: null,
            tipo: "saida" as const,
            total_centavos: 54_950,
            quantidade: 4,
          },
        ]
      : []),
  ]);
  const unico = meses.length === 1 ? meses[0] : undefined;
  const mercado = unico === undefined ? 777_001 : (MERCADO_POR_MES[unico.mes] ?? 1);
  const temNovembro = lista.includes("2026-11") && opcoes.vazio !== true;
  const totais =
    unico === undefined
      ? {
          entradas: 9_999_001,
          saidas: 8_888_002,
          saldo: 1_111_003,
          investido: { aplicado: 200_005, resgatado: 100_007, liquido: 100_009 },
        }
      : {
          entradas: unico.entradas,
          saidas: unico.saidas,
          saldo: unico.saldo,
          investido: { aplicado: 0, resgatado: 0, liquido: 0 },
        };
  const primeiro = comDados[0]?.mes ?? lista[0] ?? "2026-11";
  return {
    de,
    ate,
    meses,
    categorias: [
      {
        categoria_id: 7,
        nome: "Mercado",
        tipo: "saida",
        total_centavos: mercado,
        percentual: "32.25",
        quantidade: 9,
      },
      {
        categoria_id: 4,
        nome: "Restaurantes",
        tipo: "saida",
        total_centavos: 30_000,
        percentual: "12.00",
        quantidade: 3,
      },
      {
        categoria_id: 3,
        nome: "Moradia",
        tipo: "saida",
        total_centavos: 215_000,
        percentual: "53.96",
        quantidade: 1,
      },
    ],
    celulas,
    sem_categoria: {
      quantidade: temNovembro ? 4 : 0,
      entradas: 0,
      saidas: temNovembro ? 54_950 : 0,
    },
    totais,
    comparativo:
      opcoes.vazio === true
        ? null
        : {
            de,
            ate,
            entradas: Math.floor(totais.entradas / 2),
            saidas: Math.floor(totais.saidas / 2),
            saldo: Math.floor(totais.saldo / 2),
            investido: { aplicado: 0, resgatado: 0, liquido: 0 },
          },
    orcamentos: [
      {
        categoria_id: 7,
        limite_periodo: 120_000,
        gasto: mercado,
        restante_centavos: 120_000 - mercado,
        percentual: "107.08",
        situacao: "estourou",
      },
      {
        categoria_id: 4,
        limite_periodo: 40_000,
        gasto: 34_000,
        restante_centavos: 6_000,
        percentual: "85.00",
        situacao: "atencao",
      },
    ],
    insights: [
      {
        tipo: "meta_estourada",
        categoria_id: 7,
        valor_centavos: mercado,
        referencia_centavos: 120_000,
        variacao: "107.08",
      },
      {
        tipo: "categoria_acima_media",
        categoria_id: 4,
        valor_centavos: 60_000,
        referencia_centavos: 30_000,
        variacao: "100.00",
      },
      {
        tipo: "recorrente",
        categoria_id: 7,
        descricao: "Streaming de vídeo",
        valor_centavos: 3_990,
      },
      {
        tipo: "maiores_gastos",
        itens: [
          {
            transacao_id: 1,
            data: `${primeiro}-05`,
            descricao: "Aluguel do apartamento",
            categoria_id: 3,
            valor_centavos: 180_000,
          },
          {
            transacao_id: 2,
            data: `${primeiro}-09`,
            descricao: "Supermercado do bairro",
            categoria_id: 7,
            valor_centavos: 30_000,
          },
        ],
      },
    ],
    recorrentes: { quantidade: 1, total_mensal_centavos: 3_990 },
  };
}

function resumoFalso(mes: string, extra: Partial<Resumo> = {}): Resumo {
  const m = POR_MES.get(mes) ?? mesFalso(mes);
  return {
    mes,
    entradas: m.entradas,
    saidas: m.saidas,
    saldo_mes: m.saldo_mes,
    no_vermelho: m.no_vermelho,
    neutras: 0,
    por_categoria: [],
    sem_categoria: { quantidade: 4, entradas: 0, saidas: 54_950 },
    possiveis_duplicatas: 2,
    saldos_informados: [],
    ...extra,
  };
}

// ------------------------------------------------------------ MSW

const servidor = setupServer();
const pedidosAnalise: Array<{ de: string; ate: string }> = [];

interface OpcoesApi {
  meses?: () => Response;
  analise?: (de: string, ate: string) => Response;
  cubo?: OpcoesCubo;
}

function api(opcoes: OpcoesApi = {}) {
  servidor.use(
    // Usuario da sessao (ficticio): a casca mostra o nome no menu da conta.
    http.get("*/api/v1/eu", () =>
      HttpResponse.json({ id: 1, login: "ana", nome: "Ana", papel: "admin" }),
    ),
    http.get("*/api/v1/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 }),
    ),
    http.get("*/api/v1/meses", () => (opcoes.meses ? opcoes.meses() : HttpResponse.json(MESES))),
    http.get("*/api/v1/resumo", ({ request }) =>
      HttpResponse.json(resumoFalso(new URL(request.url).searchParams.get("mes") ?? "")),
    ),
    http.get("*/api/v1/analise", ({ request }) => {
      const q = new URL(request.url).searchParams;
      const de = q.get("de") ?? "";
      const ate = q.get("ate") ?? "";
      pedidosAnalise.push({ de, ate });
      return opcoes.analise
        ? opcoes.analise(de, ate)
        : HttpResponse.json(analiseFalsa(de, ate, opcoes.cubo));
    }),
    http.get("*/api/v1/categorias", () => HttpResponse.json(CATEGORIAS)),
    http.get("*/api/v1/orcamentos", () =>
      HttpResponse.json([
        { categoria_id: 7, limite_centavos: 120_000 },
        { categoria_id: 4, limite_centavos: 40_000 },
      ]),
    ),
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
  pedidosAnalise.length = 0;
  vi.useRealTimers();
  delete document.documentElement.dataset.tema;
  window.localStorage.clear();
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

const cartoes = () => screen.findByRole("region", { name: "Totais do período" });

async function esperarCartoes() {
  const regiao = await cartoes();
  await waitFor(() => expect(regiao.getAttribute("aria-busy")).toBe("false"));
  return regiao;
}

const parametrosDaUrl = () => new URLSearchParams(window.location.search);
const figuraEvolucao = () => screen.findByRole("figure", { name: /por mês$/ });
const figuraCategorias = () => screen.findByRole("figure", { name: "Gastos por categoria" });

/** Espera as consultas terminarem e devolve quantos pedidos de /analise houve. */
async function pedidosEstabilizados() {
  await esperarCartoes();
  await figuraCategorias();
  await new Promise((r) => setTimeout(r, 30));
  return pedidosAnalise.length;
}

// ------------------------------------------------------------ testes

describe("painel interativo: periodo em mes", () => {
  it("abre no mes mais recente; cartoes = linha do mes do payload; 2 pedidos de /analise", async () => {
    api();
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const regiao = await esperarCartoes();
    expect(screen.getByText("Novembro de 2026", { selector: "p" })).toBeTruthy();
    expect(within(regiao).getByText("R$ 3.210,00")).toBeTruthy();
    expect(within(regiao).getByText("-R$ 774,40")).toBeTruthy();
    expect(within(regiao).getByText("R$ 3.984,40")).toBeTruthy();
    expect(within(regiao).getByText("No vermelho")).toBeTruthy();
    // Sem aplicacoes/resgates no periodo: 4o cartao "nao se aplica".
    expect(within(regiao).getByText("Sem aplicações ou resgates no período")).toBeTruthy();
    // O mes (cartoes, metas, insights) + a janela de 12 meses (evolucao).
    await figuraCategorias();
    expect(new Set(pedidosAnalise.map((p) => `${p.de}..${p.ate}`))).toEqual(
      new Set(["2026-11-01..2026-11-30", "2025-12-01..2026-11-30"]),
    );
  });

  it("variacao vs periodo anterior (do comparativo) com texto, nao so cor", async () => {
    api();
    abrir("/?mes=2026-10");
    const regiao = await esperarCartoes();
    // Entradas: 500.000 contra 250.000 do comparativo = +100%.
    expect(within(regiao).getAllByText("100%").length).toBeGreaterThan(0);
    expect(within(regiao).getAllByText("vs período anterior").length).toBeGreaterThan(0);
    expect(within(regiao).getAllByText(/Subiu:/).length).toBeGreaterThan(0);
  });

  it("seletor lista so meses com movimento; trocar o mes atualiza a URL", async () => {
    api();
    abrir();
    const seletor = await screen.findByRole("combobox", { name: "Mês" });
    expect(
      within(seletor)
        .getAllByRole("option")
        .map((o) => o.getAttribute("value")),
    ).toEqual(["2026-11", "2026-10", "2026-07", "2024-03"]);
    await esperarCartoes();
    fireEvent.change(seletor, { target: { value: "2026-07" } });
    await screen.findByText("Julho de 2026", { selector: "p" });
    expect(parametrosDaUrl().get("mes")).toBe("2026-07");
    await waitFor(() => expect(pedidosAnalise.map((p) => p.de)).toContain("2026-07-01"));
  });

  it("mes corrente parcial: selo 'mes em andamento' e periodo real", async () => {
    api();
    abrir();
    const selos = await screen.findByRole("list", { name: "Situação do mês" });
    expect(within(selos).getByText("Mês em andamento")).toBeTruthy();
    expect(within(selos).getByText("Fim do histórico importado")).toBeTruthy();
    expect(screen.getByText("Mês parcial: movimentos de 01/11 a 14/11.")).toBeTruthy();
  });

  it("evolucao: lacunas explicitas 'sem extrato' (nunca zero) e mes em andamento", async () => {
    api();
    abrir();
    const figura = await figuraEvolucao();
    await waitFor(() =>
      expect(within(figura).getByText(/meses sem extrato importado/)).toBeTruthy(),
    );
    const linhas = within(within(figura).getByRole("table")).getAllByRole("row").slice(1);
    expect(linhas).toHaveLength(12);
    const porMes = Object.fromEntries(
      linhas.map((l) => [l.querySelector("th")?.textContent ?? "", l.textContent ?? ""]),
    );
    expect(porMes["agosto de 2026"]).toContain("Sem extrato");
    expect(porMes["agosto de 2026"]).not.toContain("R$ 0,00");
    expect(porMes["novembro de 2026 (em andamento)"]).toContain("R$ 3.210,00");
    expect(porMes["outubro de 2026"]).toContain("R$ 5.000,00");
  });

  it("clicar num mes da evolucao abre aquele mes (troca ?mes)", async () => {
    api();
    abrir();
    const figura = await figuraEvolucao();
    await esperarCartoes();
    fireEvent.click(within(figura).getByRole("button", { name: /^outubro de 2026/ }));
    await screen.findByText("Outubro de 2026", { selector: "p" });
    expect(parametrosDaUrl().get("mes")).toBe("2026-10");
    expect(
      screen.getAllByRole("status").some((st) => st.textContent === "Mostrando outubro de 2026"),
    ).toBe(true);
  });
});

describe("painel interativo: filtro cruzado sem requisicao", () => {
  it("clicar numa categoria: Saidas = total da categoria, demais 'nao se aplica', chip e anuncio", async () => {
    api();
    abrir();
    const total = await pedidosEstabilizados();
    const figura = await figuraCategorias();
    fireEvent.click(within(figura).getByRole("button", { name: /^Mercado: R\$/ }));

    const regiao = await esperarCartoes();
    expect(parametrosDaUrl().get("categoria")).toBe("7");
    expect(within(regiao).getByText("Saídas · Mercado")).toBeTruthy();
    // Total da categoria no mes = campo do payload (nada somado).
    expect(within(regiao).getByText("R$ 1.284,90")).toBeTruthy();
    expect(within(regiao).getAllByText("Não se aplica ao filtro de categoria")).toHaveLength(3);
    const chips = screen.getByRole("group", { name: "Filtros ativos" });
    expect(within(chips).getByText("Mercado")).toBeTruthy();
    expect(
      screen.getAllByRole("status").some((s) => s.textContent === "Filtrando por Mercado"),
    ).toBe(true);
    // A evolucao vira a serie da categoria.
    expect(await screen.findByRole("figure", { name: "Mercado por mês" })).toBeTruthy();
    // Meta e linha de meta mensal (de /orcamentos).
    await waitFor(() => expect(document.body.textContent).toContain("meta R$ 1,2 mil/mês"));
    await new Promise((r) => setTimeout(r, 30));
    expect(pedidosAnalise).toHaveLength(total);

    // De novo no mesmo item desfaz.
    fireEvent.click(within(figura).getByRole("button", { name: /^Mercado: R\$/ }));
    await waitFor(() => expect(parametrosDaUrl().get("categoria")).toBeNull());
    expect(pedidosAnalise).toHaveLength(total);
  });

  it("clicar numa meta tambem filtra; as outras metas esmaecem", async () => {
    api();
    abrir();
    await pedidosEstabilizados();
    const metas = await screen.findByRole("region", { name: "Metas do período" });
    const mercado = within(metas).getByRole("button", { name: /^Mercado: 107,1% da meta/ });
    expect(mercado.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(mercado);
    await waitFor(() => expect(parametrosDaUrl().get("categoria")).toBe("7"));
    expect(
      within(metas)
        .getByRole("button", { name: /^Mercado: 107,1% da meta/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(metas).getByRole("button", { name: /^Restaurantes: 85% da meta/ }).className,
    ).toContain("esmaecido");
  });

  it("Limpar filtros e remover chip", async () => {
    api();
    abrir("/?mes=2026-10&categoria=7");
    await esperarCartoes();
    const chips = await screen.findByRole("group", { name: "Filtros ativos" });
    fireEvent.click(within(chips).getByRole("button", { name: /Limpar filtros/ }));
    await waitFor(() => expect(parametrosDaUrl().get("categoria")).toBeNull());
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
    expect(screen.getAllByRole("status").some((s) => s.textContent === "Filtros removidos")).toBe(
      true,
    );
  });

  it("'Sem categoria' nao vira botao de filtro", async () => {
    api();
    abrir();
    const figura = await figuraCategorias();
    expect(within(figura).queryByRole("button", { name: /^Sem categoria/ })).toBeNull();
    expect(within(figura).getAllByText("Sem categoria").length).toBeGreaterThan(0);
  });
});

describe("painel interativo: intervalo (calendario)", () => {
  it("?de&ate: 1 pedido, cabecalho com datas, meses e 'Voltar ao mes'", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14");
    const regiao = await esperarCartoes();
    expect(screen.getByText("1 jul 2026 – 14 nov 2026")).toBeTruthy();
    expect(await screen.findByText("5 meses")).toBeTruthy();
    // Totais do payload (nada somado a partir das linhas).
    expect(within(regiao).getByText("R$ 99.990,01")).toBeTruthy();
    expect(within(regiao).getByText("R$ 88.880,02")).toBeTruthy();
    expect(within(regiao).getByText("R$ 11.110,03")).toBeTruthy();
    expect(within(regiao).getByText("R$ 1.000,09")).toBeTruthy();
    expect(within(regiao).getByText(/Aplicado R\$ 2 mil · Resgatado R\$ 1 mil/)).toBeTruthy();
    await figuraCategorias();
    expect(pedidosAnalise).toEqual([{ de: "2026-07-01", ate: "2026-11-14" }]);
    expect(screen.getByText(/2 meses sem extrato importado neste período/)).toBeTruthy();
  });

  it("clicar num mes da evolucao alterna o foco: cartoes = linha do mes, sem requisicao", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14");
    const total = await pedidosEstabilizados();
    const figura = await figuraEvolucao();
    fireEvent.click(within(figura).getByRole("button", { name: /^outubro de 2026/ }));
    await waitFor(() => expect(parametrosDaUrl().get("foco")).toBe("2026-10"));
    const regiao = await esperarCartoes();
    expect(within(regiao).getByText("R$ 5.000,00")).toBeTruthy(); // entradas da linha de out/26
    expect(within(regiao).getByText("R$ 4.200,00")).toBeTruthy(); // saidas
    expect(within(regiao).getByText("R$ 123,45")).toBeTruthy(); // investido liquido da linha
    expect(
      within(screen.getByRole("group", { name: "Filtros ativos" })).getByText("outubro de 2026"),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("status").some((s) => s.textContent === "Filtrando por outubro de 2026"),
    ).toBe(true);

    // categoria + foco = celula.
    fireEvent.click(
      within(await figuraCategorias()).getByRole("button", { name: /^Mercado: R\$ 900,00/ }),
    );
    await waitFor(() => expect(parametrosDaUrl().get("categoria")).toBe("7"));
    expect(within(await esperarCartoes()).getByText("R$ 900,00")).toBeTruthy();
    expect(
      screen
        .getAllByRole("status")
        .some((s) => s.textContent === "Filtrando por Mercado · outubro de 2026"),
    ).toBe(true);
    expect(screen.getByRole("link", { name: /^Ver 5 transações/ }).getAttribute("href")).toBe(
      "/transacoes?ate=2026-10-31&categoria_id=7&de=2026-10-01",
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(pedidosAnalise).toHaveLength(total);
  });

  it("'Voltar ao mes' volta ao mes do fim do periodo", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14");
    await esperarCartoes();
    fireEvent.click(await screen.findByRole("button", { name: "Voltar ao mês" }));
    await screen.findByText("Novembro de 2026", { selector: "p" });
    expect(parametrosDaUrl().get("mes")).toBe("2026-11");
    expect(parametrosDaUrl().get("de")).toBeNull();
  });

  it("calendario: atalho 'Este ano' aplica o intervalo na URL", async () => {
    api();
    abrir();
    await esperarCartoes();
    fireEvent.click(screen.getByRole("button", { name: "Escolher período" }));
    fireEvent.click(screen.getByRole("button", { name: "Este ano" }));
    await waitFor(() => expect(parametrosDaUrl().get("de")).toBe("2026-01-01"));
    expect(parametrosDaUrl().get("ate")).toBe("2026-11-14");
    expect(parametrosDaUrl().get("mes")).toBeNull();
    expect(await screen.findByText("1 jan 2026 – 14 nov 2026")).toBeTruthy();
  });

  it("modo intervalo sem 'Mes' selecionado: opcao 'Periodo personalizado'", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14");
    const seletor = (await screen.findByRole("combobox", { name: "Mês" })) as HTMLSelectElement;
    expect(seletor.value).toBe("");
    expect(within(seletor).getByRole("option", { name: "Período personalizado" })).toBeTruthy();
  });
});

describe("painel interativo: conteudo dos blocos", () => {
  it("metas, insights (texto do nucleo) e maiores gastos", async () => {
    api();
    abrir();
    const metas = await screen.findByRole("region", { name: "Metas do período" });
    expect(await within(metas).findByText("107,1%")).toBeTruthy();
    // texto da maquete a partir de restante_centavos (calculado pelo backend)
    expect(within(metas).getByText(/R\$\s*[\d.,]+ acima/)).toBeTruthy();
    expect(within(metas).getByText(/restam R\$\s*60,00/)).toBeTruthy();
    expect(within(metas).getByText("Limite mensal por categoria")).toBeTruthy();
    expect(within(metas).getByRole("link", { name: "Editar metas" }).getAttribute("href")).toBe(
      "/categorias",
    );

    const insights = await screen.findByRole("region", { name: "O que mudou" });
    expect(
      await within(insights).findByText("Meta de Mercado estourada: 107,1% do limite."),
    ).toBeTruthy();
    expect(
      within(insights).getByText("Restaurantes está 100% acima da média dos períodos anteriores."),
    ).toBeTruthy();
    expect(
      within(insights).getByText(/1 gasto recorrente soma R\$\s*39,90 por mês\./),
    ).toBeTruthy();
    expect(within(insights).getByText(/Streaming de vídeo R\$\s*39,90/)).toBeTruthy();
    expect(within(insights).getByText("Aluguel do apartamento")).toBeTruthy();
    expect(within(insights).getByText("R$ 1.800,00")).toBeTruthy();
  });

  it("categoria filtrada: insights e maiores gastos so dela", async () => {
    api();
    abrir("/?mes=2026-10&categoria=7");
    const insights = await screen.findByRole("region", { name: "O que mudou" });
    await waitFor(() => expect(within(insights).queryByText(/Restaurantes/)).toBeNull());
    expect(within(insights).getByText("Supermercado do bairro")).toBeTruthy();
    expect(within(insights).queryByText("Aluguel do apartamento")).toBeNull();
  });

  it("link para Transacoes com o mesmo mes e categoria", async () => {
    api();
    abrir("/?mes=2026-10&categoria=7");
    await esperarCartoes();
    const link = await screen.findByRole("link", {
      name: /^Ver 9 transações \(mercado · outubro de 2026\)/,
    });
    expect(link.getAttribute("href")).toBe("/transacoes?categoria_id=7&mes=2026-10");
  });

  it("avisos de sem categoria e duplicatas levam a Transacoes filtradas", async () => {
    api();
    abrir();
    await esperarCartoes();
    expect(
      await screen.findByText(
        /4 transações ainda sem categoria neste mês — parte delas pode ainda estar com a IA/,
      ),
    ).toBeTruthy();
    expect(await screen.findByText(/2 possíveis duplicatas em novembro de 2026/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Revisar pendentes" }).getAttribute("href")).toBe(
      "/transacoes?estado=pendente_revisao&mes=2026-11",
    );
    expect(
      screen.getByRole("link", { name: "Revisar possíveis duplicatas" }).getAttribute("href"),
    ).toBe("/transacoes?duplicatas=1&mes=2026-11");
  });
});

describe("painel interativo: parametros invalidos caem no padrao com aviso", () => {
  it.each([
    ["/?mes=2026-13", "não é válido", "Novembro de 2026"],
    ["/?mes=2025-01", "Não há movimentos", "Novembro de 2026"],
    [
      "/?de=2026-11-10&ate=2026-11-01",
      "período pedido no endereço não é válido",
      "Novembro de 2026",
    ],
    [
      "/?de=2020-01-01&ate=2020-02-01",
      "período pedido no endereço não é válido",
      "Novembro de 2026",
    ],
    ["/?de=2026-11-01", "período pedido no endereço não é válido", "Novembro de 2026"],
  ])("%s", async (caminho, trecho, mes) => {
    api();
    abrir(caminho);
    await screen.findByText(mes, { selector: "p" });
    expect(screen.getByText(new RegExp(trecho))).toBeTruthy();
    await esperarCartoes();
  });

  it("?categoria inexistente e ?foco fora do periodo sao ignorados com aviso", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14&categoria=999&foco=2026-01");
    await esperarCartoes();
    expect(await screen.findByText(/A categoria pedida no endereço não existe/)).toBeTruthy();
    expect(screen.getByText(/O mês pedido no endereço está fora do período/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Filtros ativos" })).toBeNull();
    expect(within(await esperarCartoes()).getByText("R$ 99.990,01")).toBeTruthy();
  });

  it("?foco no modo mes e ignorado", async () => {
    api();
    abrir("/?mes=2026-10&foco=2026-10");
    await esperarCartoes();
    expect(await screen.findByText(/O mês pedido no endereço está fora do período/)).toBeTruthy();
  });
});

describe("painel interativo: estados", () => {
  it("sem nenhuma importacao: estado vazio com CTA 'Importar primeiro extrato'", async () => {
    api({ meses: () => HttpResponse.json([]) });
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Importe seu primeiro extrato" });
    const cta = screen.getByRole("link", { name: "Importar primeiro extrato" });
    expect(cta.getAttribute("href")).toBe("/importar");
    expect(pedidosAnalise).toEqual([]);
    fireEvent.click(cta);
    await screen.findByRole("heading", { level: 1, name: "Importar" });
  });

  it("periodo sem lancamentos: estado vazio do periodo (nao o de primeiro uso)", async () => {
    api({ cubo: { vazio: true } });
    abrir("/?de=2026-08-01&ate=2026-09-30");
    await screen.findByRole("heading", { level: 2, name: "Nenhum lançamento neste período" });
    expect(screen.queryByRole("heading", { name: "Importe seu primeiro extrato" })).toBeNull();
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

  it("erro so no /analise do mes: cada bloco mostra o erro e a tentativa funciona", async () => {
    let falhar = true;
    api({
      analise: (de, ate) =>
        falhar && de === "2026-11-01" ? falhaServidor() : HttpResponse.json(analiseFalsa(de, ate)),
    });
    abrir();
    const regiao = await cartoes();
    const alerta = await within(regiao).findByRole("alert");
    // A evolucao vem da janela de 12 meses (outro pedido) e continua visivel.
    expect(await figuraEvolucao()).toBeTruthy();
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await within(regiao).findByText("-R$ 774,40");
  });

  it.each(["claro", "escuro", "bege"])(
    "sem violacoes de acessibilidade (tema %s)",
    async (tema) => {
      api();
      abrir("/?mes=2026-10&categoria=7", tema);
      await esperarCartoes();
      await figuraCategorias();
      await screen.findByRole("figure", { name: "Mercado por mês" });
      expect(document.documentElement.dataset.tema).toBe(tema);
      expect(await violacoesAxe()).toEqual([]);
    },
  );

  it("sem violacoes de acessibilidade no modo intervalo, com calendario aberto", async () => {
    api();
    abrir("/?de=2026-07-01&ate=2026-11-14");
    await esperarCartoes();
    await figuraCategorias();
    fireEvent.click(screen.getByRole("button", { name: "Escolher período" }));
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes de acessibilidade no estado vazio", async () => {
    api({ meses: () => HttpResponse.json([]) });
    abrir();
    await screen.findByRole("link", { name: "Importar primeiro extrato" });
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("painel interativo: Primeiros passos (RF-06)", () => {
  const cartao = () => screen.findByRole("region", { name: "Primeiros passos" });
  const semPendencias = () =>
    servidor.use(
      http.get("*/api/v1/resumo", ({ request }) =>
        HttpResponse.json(
          resumoFalso(new URL(request.url).searchParams.get("mes") ?? "", {
            sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
          }),
        ),
      ),
    );

  it("derivado do estado real: importou e tem meta; faltam as pendentes do mes mais recente", async () => {
    api();
    abrir();
    const regiao = await cartao();
    expect(within(regiao).getByText("2 de 3 passos concluídos")).toBeTruthy();
    expect(within(regiao).getByText(/Revisar as 4 transações sem categoria/)).toBeTruthy();
    expect(within(regiao).getByText(/Importar o primeiro extrato/)).toBeTruthy();
    const revisar = within(regiao).getByRole("link", { name: "Revisar" });
    expect(revisar.getAttribute("href")).toBe("/transacoes?estado=pendente_revisao&mes=2026-11");
    expect(within(regiao).queryByRole("link", { name: "Criar meta" })).toBeNull();
  });

  it("sem metas: oferece criar a primeira meta", async () => {
    api();
    servidor.use(http.get("*/api/v1/orcamentos", () => HttpResponse.json([])));
    abrir();
    const regiao = await cartao();
    const criar = within(regiao).getByRole("link", { name: "Criar meta" });
    expect(criar.getAttribute("href")).toBe("/categorias");
  });

  it("some sozinho quando os 3 passos estao feitos", async () => {
    api();
    semPendencias();
    abrir();
    await esperarCartoes();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("region", { name: "Primeiros passos" })).toBeNull();
  });

  it("Dispensar grava so a chave assistente.boas-vindas e nao volta", async () => {
    api();
    const primeira = abrir();
    const regiao = await cartao();
    fireEvent.click(within(regiao).getByRole("button", { name: "Dispensar" }));
    expect(screen.queryByRole("region", { name: "Primeiros passos" })).toBeNull();
    expect(Object.keys(window.localStorage)).toEqual(["assistente.boas-vindas"]);
    expect(window.localStorage.getItem("assistente.boas-vindas")).toBe("dispensado");
    primeira.unmount();
    abrir();
    await esperarCartoes();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("region", { name: "Primeiros passos" })).toBeNull();
  });

  it("primeiro uso (sem meses): so o estado vazio, sem o cartao", async () => {
    api({ meses: () => HttpResponse.json([]) });
    abrir();
    await screen.findByRole("link", { name: "Importar primeiro extrato" });
    expect(screen.queryByRole("region", { name: "Primeiros passos" })).toBeNull();
  });
});
