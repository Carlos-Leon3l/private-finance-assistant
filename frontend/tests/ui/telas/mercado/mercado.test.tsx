/**
 * Tela Mercado (RF-07) com API simulada (MSW). Todos os valores sao FALSOS, inventados: a
 * tela so FORMATA os inteiros `e4` que a API manda (nenhuma conta no frontend).
 */
import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type ArmazenamentoTema,
  type AtivoAcompanhado,
  type Briefing,
  CHAVE_TEMA,
  criarCliente,
  type FonteNoticia,
  type Mercado,
  type Noticia,
  type SerieMercado,
  type Tarefa,
} from "../../../../src/nucleo";
import { App } from "../../../../src/ui/app/App";
import { violacoesAxe } from "../../axe";

// ------------------------------------------------------------ dados falsos

const MERCADO: Mercado = {
  ultima_coleta: "2026-12-04T18:31:00-03:00",
  indicadores: [
    {
      codigo: "selic",
      nome: "Selic",
      grandeza: "taxa",
      periodicidade: "diaria",
      taxa_e4: 112_500,
      valor_e4: null,
      acumulado_12m_e4: null,
      data_referencia: "2026-12-04",
      estado: "ok",
    },
    {
      codigo: "cdi",
      nome: "CDI",
      grandeza: "taxa",
      periodicidade: "diaria",
      taxa_e4: 111_500,
      valor_e4: null,
      acumulado_12m_e4: 108_734,
      data_referencia: "2026-12-04",
      estado: "ok",
    },
    {
      codigo: "ipca",
      nome: "IPCA",
      grandeza: "taxa",
      periodicidade: "mensal",
      taxa_e4: 3_900,
      valor_e4: null,
      acumulado_12m_e4: 45_000,
      data_referencia: "2026-10-01",
      estado: "ok",
    },
    {
      codigo: "ptax",
      nome: "Dólar PTAX",
      grandeza: "valor",
      periodicidade: "diaria",
      taxa_e4: null,
      valor_e4: 54_321,
      acumulado_12m_e4: null,
      data_referencia: "2026-12-04",
      estado: "ok",
    },
  ],
  ativos: [
    {
      id: 1,
      codigo: "^BVSP",
      nome: "Ibovespa",
      tipo: "indice",
      situacao: "ok",
      estado: "ok",
      escopo: "casa",
      data_referencia: "2026-12-04",
      ultimo_valor_e4: 1_284_567_800,
      variacao_dia_e4: 12_300,
      variacao_12m_e4: 87_650,
      sparkline_e4: [1_200_000_000, 1_250_000_000, 1_284_567_800],
    },
    {
      id: 2,
      codigo: "USDBRL=X",
      nome: "Dólar",
      tipo: "moeda",
      situacao: "ok",
      estado: "ok",
      escopo: "casa",
      data_referencia: "2026-12-04",
      ultimo_valor_e4: 54_400,
      variacao_dia_e4: -4_000,
      variacao_12m_e4: -21_000,
      sparkline_e4: [56_000, 55_000, 54_400],
    },
    {
      id: 3,
      codigo: "^GSPC",
      nome: "S&P 500",
      tipo: "indice",
      situacao: "ok",
      estado: "ok",
      escopo: "casa",
      data_referencia: "2026-12-04",
      ultimo_valor_e4: 61_234_500,
      variacao_dia_e4: 0,
      variacao_12m_e4: null,
      sparkline_e4: [],
    },
  ],
};

const DESATUALIZADO: Mercado = {
  ...MERCADO,
  indicadores: MERCADO.indicadores.map((i) =>
    i.codigo === "ptax" ? { ...i, estado: "desatualizado", data_referencia: "2026-11-01" } : i,
  ),
};

function serie(periodo: SerieMercado["periodo"]): SerieMercado {
  return {
    periodo,
    inicio: "2026-11-01",
    cdi: [
      { data: "2026-11-01", valor_e4: 1_000_000 },
      { data: "2026-11-15", valor_e4: 1_004_000 },
      { data: "2026-12-01", valor_e4: 1_008_000 },
    ],
    series: [
      {
        codigo: "^BVSP",
        nome: "Ibovespa",
        pontos: [
          { data: "2026-11-01", valor_e4: 1_000_000 },
          { data: "2026-11-15", valor_e4: 1_030_000 },
          { data: "2026-12-01", valor_e4: 1_051_200 },
        ],
      },
      {
        codigo: "USDBRL=X",
        nome: "Dólar",
        pontos: [
          { data: "2026-11-01", valor_e4: 1_000_000 },
          { data: "2026-12-01", valor_e4: 980_000 },
        ],
      },
      { codigo: "^GSPC", nome: "S&P 500", pontos: [] },
    ],
  };
}

const BRIEFING: Briefing = {
  id: 9,
  gerado_em: "2026-12-04T18:32:00-03:00",
  origem: "ia",
  texto: "Ibovespa em alta de 1,23% no dia; dólar em queda de 0,40%.",
};

const NOTICIAS: Noticia[] = [
  {
    id: 1,
    fonte_id: 1,
    fonte_nome: "Jornal Fictício",
    titulo: "Copom mantém juros <b>estáveis</b>",
    link: "https://noticias.exemplo/copom",
    publicada_em: "2026-12-04T10:00:00-03:00",
  },
  {
    id: 2,
    fonte_id: 1,
    fonte_nome: "Jornal Fictício",
    titulo: "Link estranho",
    link: "javascript:alert(1)",
    publicada_em: "2026-12-04T09:00:00-03:00",
  },
];

const ATIVOS: AtivoAcompanhado[] = [
  ...MERCADO.ativos.map((a, i) => ({
    id: a.id,
    codigo: a.codigo,
    nome: a.nome,
    tipo: a.tipo,
    ordem: i,
    ativo: true,
    situacao: a.situacao,
    escopo: a.escopo,
  })),
  // Lista pessoal de quem esta logado (ficticia).
  {
    id: 4,
    codigo: "ITUB4.SA",
    nome: "Itaú",
    tipo: "acao",
    ordem: 1,
    ativo: true,
    situacao: "ok",
    escopo: "pessoal",
  },
];

const FONTES: FonteNoticia[] = [
  { id: 1, nome: "Jornal Fictício", url: "https://noticias.exemplo/rss", ativa: true },
];

// ------------------------------------------------------------ MSW

const servidor = setupServer();

interface Contadores {
  mercado: number;
  serie: string[];
  atualizar: number;
  criarAtivo: unknown[];
  criarFonte: unknown[];
  consultasTarefas: string[];
}
let c: Contadores;

interface OpcoesApi {
  papel?: "admin" | "membro";
  mercado?: () => Response | Promise<Response>;
  tarefas?: () => Tarefa[];
  noticias?: Noticia[];
  briefing?: () => Response;
  criarAtivo?: () => Response;
}

const problema = (status: number, codigo: string) =>
  HttpResponse.json(
    {
      type: `urn:assistente:problema:${codigo}`,
      title: "x",
      status,
      detail: "segredo do servidor",
    },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

function api(o: OpcoesApi = {}) {
  servidor.use(
    // Usuario da sessao (ficticio): a casca mostra o nome no menu da conta.
    http.get("*/api/v1/eu", () =>
      HttpResponse.json({ id: 1, login: "ana", nome: "Ana", papel: o.papel ?? "admin" }),
    ),
    http.get("*/api/v1/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 }),
    ),
    http.get("*/api/v1/meses", () => HttpResponse.json([])),
    http.get("*/api/v1/importacoes", () => HttpResponse.json([])),
    http.get("*/api/v1/tarefas", ({ request }) => {
      c.consultasTarefas.push(new URL(request.url).search);
      return HttpResponse.json(o.tarefas ? o.tarefas() : []);
    }),
    http.get("*/api/v1/mercado", () => {
      c.mercado += 1;
      return o.mercado ? o.mercado() : HttpResponse.json(MERCADO);
    }),
    http.get("*/api/v1/mercado/serie", ({ request }) => {
      const p = (new URL(request.url).searchParams.get("periodo") ??
        "1a") as SerieMercado["periodo"];
      c.serie.push(p);
      return HttpResponse.json(serie(p));
    }),
    http.get("*/api/v1/briefing", () => (o.briefing ? o.briefing() : HttpResponse.json(BRIEFING))),
    http.get("*/api/v1/noticias", () => HttpResponse.json(o.noticias ?? NOTICIAS)),
    http.get("*/api/v1/mercado/ativos", () => HttpResponse.json(ATIVOS)),
    http.get("*/api/v1/noticias/fontes", () => HttpResponse.json(FONTES)),
    http.post("*/api/v1/mercado/atualizar", () => {
      c.atualizar += 1;
      return HttpResponse.json({ tarefa_id: 77 }, { status: 202 });
    }),
    http.post("*/api/v1/mercado/ativos", async ({ request }) => {
      c.criarAtivo.push(await request.json());
      return o.criarAtivo
        ? o.criarAtivo()
        : HttpResponse.json({ ...ATIVOS[0], id: 9 }, { status: 201 });
    }),
    http.post("*/api/v1/noticias/fontes", async ({ request }) => {
      c.criarFonte.push(await request.json());
      return HttpResponse.json(FONTES[0], { status: 201 });
    }),
  );
}

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  c = { mercado: 0, serie: [], atualizar: 0, criarAtivo: [], criarFonte: [], consultasTarefas: [] };
  document.documentElement.lang = "pt-BR";
  document.title = "Mercado";
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 4, 20, 0, 0));
});
afterEach(() => {
  servidor.resetHandlers();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "onLine");
  window.dispatchEvent(new Event("online"));
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
});
afterAll(() => servidor.close());

function memoria(tema?: string): ArmazenamentoTema {
  const valores: Record<string, string> = tema === undefined ? {} : { [CHAVE_TEMA]: tema };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

function abrir(caminho = "/mercado", tema?: string) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0, gcTime: Number.POSITIVE_INFINITY } },
  });
  return render(
    <App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(tema)} />,
  );
}

const regiaoIndicadores = () => screen.findByRole("region", { name: "Indicadores" });
const figura = () => screen.findByRole("figure", { name: /base 100/ });
const listaAtivos = async () =>
  within(await screen.findByRole("region", { name: "Ativos" })).getByRole("list");

async function esperarPopulado() {
  await regiaoIndicadores();
  await figura();
  await screen.findByText(BRIEFING.texto);
  await screen.findByRole("link", { name: /Copom/ });
}

// ------------------------------------------------------------ testes

describe("tela Mercado: estados", () => {
  it("aparece na navegacao e abre sob demanda", async () => {
    api();
    abrir("/");
    const nav = await screen.findByRole("navigation", { name: "Principal" });
    fireEvent.click(within(nav).getByRole("link", { name: "Mercado" }));
    await screen.findByRole("heading", { level: 1, name: "Mercado" });
    await regiaoIndicadores();
  });

  it("carregando: skeleton e aviso para leitor de tela", async () => {
    api({ mercado: () => new Promise<Response>(() => undefined) });
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Mercado" });
    expect(screen.getByText("Carregando o mercado")).toBeTruthy();
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("vazio (sem coleta): explica e oferece Atualizar agora", async () => {
    api({ mercado: () => HttpResponse.json({ ...MERCADO, ultima_coleta: null }) });
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Nenhuma coleta ainda" });
    expect(screen.getByRole("button", { name: /Atualizar agora/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Editar lista" })).toBeTruthy();
    expect(c.serie).toEqual([]);
  });

  it("populado: indicadores formatados do e4, mesmo cartao do Painel", async () => {
    api();
    abrir();
    const regiao = await regiaoIndicadores();
    expect(within(regiao).getByText("11,25%")).toBeTruthy();
    expect(within(regiao).getByText("R$ 5,4321")).toBeTruthy();
    expect(within(regiao).getByText("0,39%")).toBeTruthy();
    expect(within(regiao).getByText(/12 meses: 10,87%/)).toBeTruthy();
    expect(within(regiao).getByText(/12 meses: 4,50%/)).toBeTruthy();
    expect(within(regiao).getByText(/Mês 10\/2026/)).toBeTruthy();
    expect(screen.getByText(/Última coleta: 04\/12\/2026 às/)).toBeTruthy();
  });

  it("populado: lista com variacao com sinal e palavra (nunca so cor) e sparkline", async () => {
    api();
    abrir();
    const lista = await listaAtivos();
    const ibov = within(lista).getByRole("button", { name: /Ibovespa/ });
    expect(ibov.textContent).toContain("128.457 pts");
    expect(ibov.textContent).toContain("+1,23%");
    expect(ibov.textContent).toContain("(alta)");
    expect(ibov.textContent).toContain("+8,77%");
    expect(ibov.querySelector("svg polyline")).not.toBeNull();
    const dolar = within(lista).getByRole("button", { name: /Dólar/ });
    expect(dolar.textContent).toContain("R$ 5,4400");
    expect(dolar.textContent).toContain("-0,40%");
    expect(dolar.textContent).toContain("(queda)");
    const sp = within(lista).getByRole("button", { name: /S&P 500/ });
    expect(sp.textContent).toContain("0,00%");
    expect(sp.textContent).toContain("(estável)");
    expect(sp.textContent).toContain("sem dados");
  });

  it("populado: resumo do dia com origem discreta e manchetes seguras", async () => {
    api();
    abrir();
    await esperarPopulado();
    expect(screen.getByText(/Escrito pela IA local/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /Copom/ });
    expect(link.getAttribute("href")).toBe("https://noticias.exemplo/copom");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toContain("(abre em nova aba)");
    // Titulo e texto puro: o HTML do feed nao vira elemento.
    expect(link.querySelector("b")).toBeNull();
    expect(link.textContent).toContain("<b>estáveis</b>");
    // Link que nao e http(s) nao vira link.
    expect(screen.queryByRole("link", { name: /Link estranho/ })).toBeNull();
    expect(screen.getByText("Link estranho")).toBeTruthy();
  });

  it("resumo automatico e ausencia de resumo", async () => {
    api({ briefing: () => problema(404, "briefing_inexistente") });
    abrir();
    await screen.findByText(/Ainda não há resumo/);
  });

  it("resumo deterministico: origem indicada", async () => {
    api({ briefing: () => HttpResponse.json({ ...BRIEFING, origem: "deterministico" }) });
    abrir();
    await screen.findByText(/Texto automático \(sem IA\)/);
  });

  it("desatualizado: selo com a data de referencia", async () => {
    api({ mercado: () => HttpResponse.json(DESATUALIZADO) });
    abrir();
    const regiao = await regiaoIndicadores();
    expect(within(regiao).getByText("Desatualizado · 01/11/2026")).toBeTruthy();
  });

  it("erro: mensagem amigavel (sem o detail do servidor) e tentar de novo", async () => {
    let falhar = true;
    api({ mercado: () => (falhar ? problema(500, "erro_interno") : HttpResponse.json(MERCADO)) });
    abrir();
    const alerta = await screen.findByRole("alert");
    expect(within(alerta).getByText(/Erro interno no assistente/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("segredo do servidor");
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await regiaoIndicadores();
  });

  it("offline: mostra o que ja carregou e pausa Atualizar agora", async () => {
    api();
    abrir();
    await esperarPopulado();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await screen.findByText(/Sem conexão\./);
    const botao = screen.getByRole("button", { name: /Atualizar agora/ });
    expect((botao as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(botao);
    expect(c.atualizar).toBe(0);
    expect(screen.getByText("11,25%")).toBeTruthy();
  });
});

describe("tela Mercado: grafico e filtro cruzado", () => {
  it("clicar num ativo destaca a linha, sem pedido novo; trocar periodo pede o periodo", async () => {
    api();
    abrir();
    await esperarPopulado();
    expect(c.serie).toEqual(["1a"]);
    const lista = await listaAtivos();
    const ibov = within(lista).getByRole("button", { name: /Ibovespa/ });
    fireEvent.click(ibov);
    await waitFor(() => expect(ibov.getAttribute("aria-pressed")).toBe("true"));
    expect(new URLSearchParams(window.location.search).get("ativo")).toBe("^BVSP");
    const fig = await figura();
    expect(fig.querySelector("polyline[data-serie='^BVSP']")?.getAttribute("data-destaque")).toBe(
      "sim",
    );
    expect(fig.querySelector("polyline[data-serie='USDBRL=X']")?.getAttribute("opacity")).toBe(
      "0.3",
    );
    // Legenda do grafico tambem e o controle (mesmo estado).
    expect(
      within(fig)
        .getByRole("button", { name: /Ibovespa/ })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("group", { name: "Filtros ativos" }).textContent).toContain("Ibovespa");
    expect(c.serie).toEqual(["1a"]);

    // Clicar de novo tira o destaque.
    fireEvent.click(ibov);
    await waitFor(() => expect(ibov.getAttribute("aria-pressed")).toBe("false"));

    fireEvent.click(screen.getByRole("button", { name: "5 anos" }));
    await waitFor(() => expect(c.serie).toEqual(["1a", "5a"]));
    expect(new URLSearchParams(window.location.search).get("periodo")).toBe("5a");
    expect(screen.getByRole("button", { name: "5 anos" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("CDI aparece como referencia e serie sem pontos fica marcada como sem dados", async () => {
    api();
    abrir();
    const fig = await figura();
    expect(within(fig).getByText("CDI (referência)")).toBeTruthy();
    const sp = within(fig).getByRole("button", { name: /S&P 500/ });
    expect(sp.textContent).toBe("S&P 500 (sem dados)");
  });
});

describe("tela Mercado: Atualizar agora", () => {
  it("coletando: mostra o andamento e recarrega ao concluir", async () => {
    let status: Tarefa["status"] | null = null;
    api({
      tarefas: () =>
        status === null
          ? []
          : [
              {
                id: 77,
                tipo: "coletar_mercado",
                status,
                itens: 0,
                tentativas: 0,
                erro: null,
                criada_em: new Date().toISOString(),
              },
            ],
    });
    abrir();
    await esperarPopulado();
    const antes = c.mercado;
    status = "processando";
    fireEvent.click(screen.getByRole("button", { name: /Atualizar agora/ }));
    await screen.findByText(/Coletando cotações, indicadores e manchetes/);
    expect(c.atualizar).toBe(1);
    expect(screen.getByRole("button", { name: /Atualizando/ }).getAttribute("aria-busy")).toBe(
      "true",
    );
    status = "concluida";
    await screen.findByText("Mercado atualizado.", {}, { timeout: 6000 });
    await waitFor(() => expect(c.mercado).toBeGreaterThan(antes));
    // So a fila da coleta e consultada (classificacao pendente nao prende o polling).
    expect(new Set(c.consultasTarefas)).toEqual(new Set(["?tipo=coletar_mercado"]));
  }, 15_000);

  const pendente = (criadaEm: string): Tarefa => ({
    id: 77,
    tipo: "coletar_mercado",
    status: "pendente",
    itens: 0,
    tentativas: 0,
    erro: null,
    criada_em: criadaEm,
  });

  it("worker parado: coleta pendente demais vira aviso", async () => {
    const criada = new Date(2026, 11, 4, 20, 0, 0).toISOString();
    api({ tarefas: () => [pendente(criada)] });
    abrir();
    await screen.findByText(/aguardando o processador de tarefas/);
    expect(screen.queryByText(/parece parado/)).toBeNull();
    vi.setSystemTime(new Date(2026, 11, 4, 20, 1, 0));
    await screen.findByText(/parece parado/, {}, { timeout: 6000 });
  }, 15_000);

  it("worker parado conta da criacao da tarefa (API), nao da abertura da tela", async () => {
    // Pedida 5 min antes de abrir a tela: o aviso aparece ja na primeira leitura.
    const criada = new Date(2026, 11, 4, 19, 55, 0).toISOString();
    api({ tarefas: () => [pendente(criada)] });
    abrir();
    await screen.findByText(/parece parado/);
  });

  it("assistente fora do ar (mesmo sinal /saude da casca)", async () => {
    api();
    servidor.use(http.get("*/api/v1/saude", () => problema(500, "erro_interno")));
    abrir();
    await screen.findByText(/O assistente está fora do ar/);
  });
});

describe("tela Mercado: Editar lista", () => {
  async function abrirFolha(o: OpcoesApi = {}) {
    api(o);
    abrir();
    await esperarPopulado();
    fireEvent.click(screen.getByRole("button", { name: "Editar lista" }));
    const folha = await screen.findByRole("dialog", { name: "Editar lista" });
    await within(folha).findByText("Jornal Fictício");
    await within(folha).findByRole("region", { name: "Minha lista" });
    return folha;
  }
  const secao = (folha: HTMLElement, nome: string) =>
    within(folha).getByRole("region", { name: nome });

  function preencher(alvo: HTMLElement, codigo: string, nome: string) {
    fireEvent.change(within(alvo).getByRole("textbox", { name: "Código (ticker)" }), {
      target: { value: codigo },
    });
    fireEvent.change(within(alvo).getByRole("textbox", { name: "Nome" }), {
      target: { value: nome },
    });
  }

  it("duas secoes: Minha lista e Lista da casa, cada ativo na sua", async () => {
    const folha = await abrirFolha();
    const minha = secao(folha, "Minha lista");
    const casa = secao(folha, "Lista da casa");
    expect(within(minha).getByText("Itaú")).toBeTruthy();
    expect(within(minha).queryByText("Ibovespa")).toBeNull();
    expect(within(casa).getByText("Ibovespa")).toBeTruthy();
    expect(within(casa).queryByText("Itaú")).toBeNull();
    // Admin edita a casa.
    expect(within(casa).getByRole("button", { name: "Remover ^BVSP" })).toBeTruthy();
    expect(within(casa).getByRole("button", { name: "Adicionar à lista da casa" })).toBeTruthy();
  });

  it("valida o ticker no cliente, normaliza e envia escopo pessoal explicito", async () => {
    const folha = await abrirFolha();
    const minha = secao(folha, "Minha lista");
    const codigo = within(minha).getByRole("textbox", { name: "Código (ticker)" });
    fireEvent.change(codigo, { target: { value: "petr 4" } });
    fireEvent.click(within(minha).getByRole("button", { name: "Adicionar à minha lista" }));
    await within(minha).findByText(/Use até 15 letras/);
    expect(codigo.getAttribute("aria-invalid")).toBe("true");
    expect(within(minha).getByText(/Dê um nome/)).toBeTruthy();
    expect(c.criarAtivo).toEqual([]);

    preencher(minha, " petr4.sa ", "Petrobras");
    fireEvent.click(within(minha).getByRole("button", { name: "Adicionar à minha lista" }));
    await waitFor(() =>
      expect(c.criarAtivo).toEqual([
        { codigo: "PETR4.SA", nome: "Petrobras", tipo: "acao", escopo: "pessoal" },
      ]),
    );
  });

  it("admin adiciona a lista da casa com escopo casa explicito", async () => {
    const folha = await abrirFolha();
    const casa = secao(folha, "Lista da casa");
    preencher(casa, "vale3.sa", "Vale");
    fireEvent.click(within(casa).getByRole("button", { name: "Adicionar à lista da casa" }));
    await waitFor(() =>
      expect(c.criarAtivo).toEqual([
        { codigo: "VALE3.SA", nome: "Vale", tipo: "acao", escopo: "casa" },
      ]),
    );
  });

  it("codigo que ja esta na casa: avisa antes de enviar (ja_na_casa)", async () => {
    const folha = await abrirFolha();
    const minha = secao(folha, "Minha lista");
    preencher(minha, "^bvsp", "Ibovespa de novo");
    fireEvent.click(within(minha).getByRole("button", { name: "Adicionar à minha lista" }));
    await within(minha).findByText(/já está na lista da casa/);
    expect(c.criarAtivo).toEqual([]);
  });

  it.each([
    ["ativo_duplicado", 409, "Esse ativo já está na lista."],
    ["ja_na_casa", 409, "já está na lista da casa"],
    ["limite_lista_pessoal", 409, "Sua lista já tem 20 ativos"],
    ["limite_coleta", 409, "120 códigos diferentes"],
    ["so_admin", 403, "Só quem administra o assistente"],
  ])("erro RFC 7807 %s vira texto amigavel", async (codigo, status, texto) => {
    const folha = await abrirFolha({ criarAtivo: () => problema(status, codigo) });
    const minha = secao(folha, "Minha lista");
    preencher(minha, "WEGE3.SA", "WEG");
    fireEvent.click(within(minha).getByRole("button", { name: "Adicionar à minha lista" }));
    const alerta = await within(minha).findByRole("alert");
    expect(alerta.textContent).toContain(texto);
    expect(folha.textContent).not.toContain("segredo do servidor");
  });

  it("membro: casa e fontes so leitura; a propria lista continua editavel", async () => {
    const folha = await abrirFolha({ papel: "membro" });
    const casa = secao(folha, "Lista da casa");
    expect(within(casa).getByText("Ibovespa")).toBeTruthy();
    expect(within(casa).getByText(/Só quem administra o assistente muda esta lista/)).toBeTruthy();
    expect(within(casa).queryByRole("button")).toBeNull();
    expect(within(casa).queryByRole("checkbox")).toBeNull();
    expect(within(casa).queryByRole("textbox")).toBeNull();
    const fontes = secao(folha, "Fontes de notícias");
    expect(within(fontes).queryByRole("button")).toBeNull();
    expect(within(fontes).queryByRole("textbox")).toBeNull();
    const minha = secao(folha, "Minha lista");
    expect(within(minha).getByRole("button", { name: "Remover ITUB4.SA" })).toBeTruthy();
    preencher(minha, "bbas3.sa", "Banco do Brasil");
    fireEvent.click(within(minha).getByRole("button", { name: "Adicionar à minha lista" }));
    await waitFor(() =>
      expect(c.criarAtivo).toEqual([
        { codigo: "BBAS3.SA", nome: "Banco do Brasil", tipo: "acao", escopo: "pessoal" },
      ]),
    );
  });

  it("fonte de noticias so aceita https", async () => {
    const folha = await abrirFolha();
    const nome = within(folha).getByRole("textbox", { name: "Nome da fonte" });
    const url = within(folha).getByRole("textbox", { name: "Endereço do feed (RSS ou Atom)" });
    fireEvent.change(nome, { target: { value: "Outro jornal" } });
    fireEvent.change(url, { target: { value: "http://feeds.exemplo/rss" } });
    fireEvent.click(within(folha).getByRole("button", { name: "Adicionar fonte" }));
    await within(folha).findByText(/Use um endereço seguro/);
    expect(c.criarFonte).toEqual([]);
    fireEvent.change(url, { target: { value: "https://feeds.exemplo/rss" } });
    fireEvent.click(within(folha).getByRole("button", { name: "Adicionar fonte" }));
    await waitFor(() =>
      expect(c.criarFonte).toEqual([{ nome: "Outro jornal", url: "https://feeds.exemplo/rss" }]),
    );
  });

  it("sem violacoes de acessibilidade com a folha aberta (admin)", async () => {
    await abrirFolha();
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes de acessibilidade com a folha aberta (membro)", async () => {
    await abrirFolha({ papel: "membro" });
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("tela Mercado: origem dos ativos", () => {
  it("selo diz de qual lista cada ativo vem (icone + texto)", async () => {
    const pessoal = {
      ...MERCADO.ativos[0],
      id: 4,
      codigo: "ITUB4.SA",
      nome: "Itaú",
      tipo: "acao",
      escopo: "pessoal",
    } as Mercado["ativos"][number];
    api({ mercado: () => HttpResponse.json({ ...MERCADO, ativos: [...MERCADO.ativos, pessoal] }) });
    abrir();
    const lista = await listaAtivos();
    const ibov = within(lista).getByRole("button", { name: /Ibovespa/ });
    expect(ibov.textContent).toContain("Da casa");
    const itau = within(lista).getByRole("button", { name: /Itaú/ });
    expect(itau.textContent).toContain("Minha lista");
    expect(itau.querySelector("svg")).not.toBeNull();
  });
});

describe("tela Mercado: acessibilidade", () => {
  it.each(["claro", "escuro", "bege"])("sem violacoes (tema %s)", async (tema) => {
    api({ mercado: () => HttpResponse.json(DESATUALIZADO) });
    abrir("/mercado?ativo=%5EBVSP", tema);
    await esperarPopulado();
    expect(document.documentElement.dataset.tema).toBe(tema);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes no estado vazio", async () => {
    api({ mercado: () => HttpResponse.json({ ...MERCADO, ultima_coleta: null }) });
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Nenhuma coleta ainda" });
    expect(await violacoesAxe()).toEqual([]);
  });
});
