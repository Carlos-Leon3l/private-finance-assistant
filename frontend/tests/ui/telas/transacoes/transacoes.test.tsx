/**
 * Tela Transacoes (RF-04) contra uma API falsa (MSW). Todos os valores sao INVENTADOS.
 */
import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { delay, HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type ArmazenamentoTema,
  type Categoria,
  CHAVE_TEMA,
  type Correcao,
  chaves,
  criarCliente,
  type Mes,
  type Transacao,
} from "../../../../src/nucleo";
import { App } from "../../../../src/ui/app/App";
import { violacoesAxe } from "../../axe";

const MESES: Mes[] = [mes("2026-12", 0), mes("2026-11", 4), mes("2026-10", 2)];

const CATEGORIAS: Categoria[] = [
  cat(1, "Mercado", "saida"),
  cat(2, "Salário", "entrada"),
  cat(3, "Transporte", "saida"),
  cat(4, "Transferências", "neutra"),
  { ...cat(5, "Antiga", "saida"), ativa: false },
];

function mes(m: string, quantidade: number): Mes {
  return {
    mes: m,
    quantidade,
    entradas: 0,
    saidas: 0,
    saldo_mes: 0,
    no_vermelho: false,
    primeira_data: `${m}-01`,
    ultima_data: `${m}-28`,
  };
}

function cat(id: number, nome: string, tipo: Categoria["tipo"]): Categoria {
  return { id, nome, tipo, ativa: true, padrao: true, protegida: false, investimento: false };
}

function tx(id: number, extra: Partial<Transacao> = {}): Transacao {
  return {
    id,
    data: "2026-11-12",
    descricao: `Compra falsa ${id}`,
    valor_centavos: -1_000 - id,
    sinal: "debito",
    categoria_id: 1,
    origem: "regra",
    estado: "classificada",
    confianca: null,
    sugestao_categoria_id: null,
    conta_id: 1,
    importacao_id: 1,
    formato: "ofx",
    possivel_duplicata: false,
    ...extra,
  };
}

const DESCRICAO_LONGA = `PAGAMENTO <script>alert(1)</script> ${"LOJA MUITO COMPRIDA ".repeat(8)}FIM`;

const PADRAO: Transacao[] = [
  tx(1, { descricao: "Mercado do bairro", valor_centavos: -8_490 }),
  tx(2, {
    descricao: "Salario falso",
    valor_centavos: 715_000,
    sinal: "credito",
    categoria_id: 2,
    origem: "ia",
    confianca: 0.874,
  }),
  tx(3, { descricao: "Ajuste manual", categoria_id: 3, origem: "usuario" }),
  tx(4, {
    descricao: DESCRICAO_LONGA,
    categoria_id: null,
    origem: null,
    estado: "pendente_revisao",
    confianca: 0.42,
    sugestao_categoria_id: 3,
  }),
];

interface Pedido {
  readonly q: URLSearchParams;
}

const servidor = setupServer();

/** 4xx: o hook nao repete (sem esperar os atrasos de nova tentativa no teste). */
const falha = () =>
  HttpResponse.json(
    { type: "urn:assistente:problema:validacao", status: 400 },
    { status: 400, headers: { "Content-Type": "application/problem+json" } },
  );
let pedidos: Pedido[] = [];
let lista: (q: URLSearchParams) => Response | Promise<Response>;

function pagina(itens: Transacao[], total = itens.length, numero = 1) {
  return HttpResponse.json({ itens, total, pagina: numero, por_pagina: 50 });
}

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
afterAll(() => servidor.close());

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Transações";
  pedidos = [];
  lista = () => pagina(PADRAO);
  servidor.use(
    // Usuario da sessao (ficticio): a casca mostra o nome no menu da conta.
    http.get("*/api/v1/eu", () =>
      HttpResponse.json({ id: 1, login: "ana", nome: "Ana", papel: "admin" }),
    ),
    http.get("*/api/v1/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 }),
    ),
    http.get("*/api/v1/meses", () => HttpResponse.json(MESES)),
    http.get("*/api/v1/categorias", () => HttpResponse.json(CATEGORIAS)),
    http.get("*/api/v1/transacoes", ({ request }) => {
      const q = new URL(request.url).searchParams;
      pedidos.push({ q });
      return lista(q);
    }),
    // Fallbacks para navegacao entre rotas (ex.: CTA "Importar extrato"):
    http.get("*/api/v1/perfis", () => HttpResponse.json({ nomes: [] })),
    http.get("*/api/v1/contas", () => HttpResponse.json([])),
    http.get("*/api/v1/importacoes", () => HttpResponse.json([])),
    // A casca consulta o contador "para revisar" do mes mais recente.
    http.get("*/api/v1/resumo", () =>
      HttpResponse.json({
        mes: "2026-11",
        sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
      }),
    ),
    http.get("*/api/v1/tarefas", () => HttpResponse.json([])),
  );
});

afterEach(() => {
  servidor.resetHandlers();
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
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

function abrir(caminho = "/transacoes", tema?: string) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY } },
  });
  render(<App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(tema)} />);
  return consultas;
}

async function listaPronta() {
  return screen.findByText(/mostrando \d+ de/);
}

function ultimo(): URLSearchParams {
  const p = pedidos.at(-1);
  if (p === undefined) {
    throw new Error("nenhum pedido de transacoes");
  }
  return p.q;
}

function itens() {
  return screen.getAllByRole("button", {
    name: /Compra falsa|Mercado do bairro|Salario|Ajuste|PAGAMENTO/,
  });
}

/**
 * Folga para o debounce da busca + a consulta nova, mesmo com a suite inteira em paralelo
 * (sob carga, 5 s ja nao bastaram algumas vezes).
 */
const ESPERA_DEBOUNCE = { timeout: 12_000 };

describe("lista (RF-04)", () => {
  it("abre no mes mais recente COM movimento e mostra data, descricao, valor, categoria e origem", async () => {
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Transações" });
    await listaPronta();
    expect(ultimo().get("mes")).toBe("2026-11");
    expect(ultimo().get("por_pagina")).toBe("50");
    expect(screen.getByText("Novembro de 2026 · mostrando 4 de 4 transações")).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Mês" }) as HTMLSelectElement).value).toBe(
      "2026-11",
    );

    const mercado = screen.getByRole("button", { name: /Mercado do bairro/ });
    expect(mercado.textContent).toContain("12/11/2026");
    expect(mercado.textContent).toContain("−R$ 84,90");
    expect(mercado.textContent).toContain("Saída de R$ 84,90");
    expect(mercado.textContent).toContain("Mercado");
    expect(mercado.textContent).toContain("Classificada por regra");

    const salario = screen.getByRole("button", { name: /Salario falso/ });
    expect(salario.textContent).toContain("+R$ 7.150,00");
    expect(salario.textContent).toContain("IA · 87%");
    expect(salario.textContent).toContain("Classificada pela IA com 87% de confiança");
    expect(screen.getByRole("button", { name: /Ajuste manual/ }).textContent).toContain("Você");
  });

  it("descricao longa com HTML e truncada so na tela: texto completo no DOM e no title", async () => {
    abrir();
    await listaPronta();
    const item = screen.getByRole("button", { name: /PAGAMENTO/ });
    const descricao = within(item).getByTitle(DESCRICAO_LONGA);
    expect(descricao.textContent).toBe(DESCRICAO_LONGA);
    expect(document.querySelector("script")).toBeNull();
    expect(item.textContent).toContain("Precisa da sua revisão");
  });

  it("le os filtros da URL (sobrevive a recarregar) e manda para a API", async () => {
    abrir("/transacoes?mes=2026-10&categoria=3&estado=pendente_revisao&busca=padaria");
    await listaPronta();
    const q = ultimo();
    expect(q.get("mes")).toBe("2026-10");
    expect(q.get("categoria_id")).toBe("3");
    expect(q.get("estado")).toBe("pendente_revisao");
    expect(q.get("busca")).toBe("padaria");
    expect((screen.getByRole("combobox", { name: "Estado" }) as HTMLSelectElement).value).toBe(
      "pendente_revisao",
    );
    await waitFor(() =>
      expect((screen.getByRole("combobox", { name: "Categoria" }) as HTMLSelectElement).value).toBe(
        "3",
      ),
    );
    expect(
      (screen.getByRole("searchbox", { name: "Buscar na descrição" }) as HTMLInputElement).value,
    ).toBe("padaria");
  });

  it("atalho do Painel: ?estado=pendente_revisao filtra so o que precisa de revisao", async () => {
    abrir("/transacoes?estado=pendente_revisao");
    await listaPronta();
    expect(ultimo().get("estado")).toBe("pendente_revisao");
    expect(ultimo().get("mes")).toBe("2026-11");
  });

  it("valores invalidos na URL sao ignorados sem quebrar", async () => {
    abrir("/transacoes?mes=2026-13&categoria=abc&estado=xyz&busca=%20");
    await listaPronta();
    const q = ultimo();
    expect(q.get("mes")).toBe("2026-11");
    expect(q.has("categoria_id")).toBe(false);
    expect(q.has("estado")).toBe(false);
    expect(q.has("busca")).toBe(false);
  });

  it("trocar um filtro atualiza a URL e a consulta", async () => {
    abrir();
    await listaPronta();
    fireEvent.change(screen.getByRole("combobox", { name: "Estado" }), {
      target: { value: "sem_categoria" },
    });
    await waitFor(() => expect(window.location.search).toBe("?estado=sem_categoria"));
    await waitFor(() => expect(ultimo().get("estado")).toBe("sem_categoria"));
    fireEvent.change(screen.getByRole("combobox", { name: "Mês" }), {
      target: { value: "2026-10" },
    });
    await waitFor(() => expect(window.location.search).toBe("?mes=2026-10&estado=sem_categoria"));
  });

  it("busca espera a pausa na digitacao; so comecar a buscar empilha historico", async () => {
    abrir();
    await listaPronta();
    const antes = pedidos.length;
    const historico = window.history.length;
    const campo = screen.getByRole("searchbox", { name: "Buscar na descrição" });
    for (const parcial of ["m", "me", "mer", "merc"]) {
      fireEvent.change(campo, { target: { value: parcial } });
    }
    expect((campo as HTMLInputElement).value).toBe("merc");
    expect(window.location.search).toBe("");
    await waitFor(() => expect(window.location.search).toBe("?busca=merc"), ESPERA_DEBOUNCE);
    await waitFor(() => expect(ultimo().get("busca")).toBe("merc"), ESPERA_DEBOUNCE);
    // Nenhuma busca parcial ("m", "me", "mer") chegou a sair. Uma releitura da mesma busca
    // (ex.: o cache revalidando sob carga) nao e erro, por isso compara os valores distintos.
    const buscas = pedidos.slice(antes).map((p) => p.q.get("busca"));
    expect([...new Set(buscas.filter((b) => b !== null))]).toEqual(["merc"]);
    // vazia -> preenchida: uma entrada nova (voltar desfaz a busca inteira).
    expect(window.history.length).toBe(historico + 1);

    // Refinar e apagar substituem a entrada atual.
    fireEvent.change(campo, { target: { value: "mercado" } });
    await waitFor(() => expect(window.location.search).toBe("?busca=mercado"), ESPERA_DEBOUNCE);
    fireEvent.change(campo, { target: { value: "" } });
    await waitFor(() => expect(window.location.search).toBe(""), ESPERA_DEBOUNCE);
    expect(window.history.length).toBe(historico + 1);
  }, 45_000);

  it("mes malformado vindo de /meses e ignorado sem derrubar a tela", async () => {
    servidor.use(
      http.get("*/api/v1/meses", () =>
        HttpResponse.json([mes("2026-13", 9), mes("lixo", 3), ...MESES]),
      ),
    );
    abrir();
    await listaPronta();
    expect(ultimo().get("mes")).toBe("2026-11");
    const opcoes = within(screen.getByRole("combobox", { name: "Mês" })).getAllByRole("option");
    expect(opcoes.map((o) => (o as HTMLOptionElement).value)).toEqual([
      "2026-12",
      "2026-11",
      "2026-10",
    ]);
  });

  it("trocar filtro mantem a lista anterior (atualizando) ate a nova chegar", async () => {
    abrir();
    await listaPronta();
    let liberar: () => void = () => undefined;
    lista = async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return pagina([tx(9, { descricao: "Resultado novo" })]);
    };
    fireEvent.change(screen.getByRole("combobox", { name: "Estado" }), {
      target: { value: "classificada" },
    });
    await screen.findByText("Atualizando a lista…");
    expect(screen.getByRole("button", { name: /Mercado do bairro/ })).toBeTruthy();
    expect(screen.queryByText("Carregando transações")).toBeNull();
    await act(async () => liberar());
    await screen.findByRole("button", { name: /Resultado novo/ });
    expect(screen.queryByRole("button", { name: /Mercado do bairro/ })).toBeNull();
    expect(screen.getByText("Novembro de 2026 · mostrando 1 de 1 transação")).toBeTruthy();
  });

  it("paginas sobrepostas (lista mudou entre paginas) nao repetem itens", async () => {
    const todas = Array.from({ length: 60 }, (_, i) => tx(i + 1));
    lista = (q) => {
      const n = Number(q.get("pagina"));
      // A 2a pagina "anda" 1 posicao: repete a transacao 50.
      return n === 1 ? pagina(todas.slice(0, 50), 60, 1) : pagina(todas.slice(49, 60), 60, 2);
    };
    abrir();
    await screen.findByText("Novembro de 2026 · mostrando 50 de 60 transações");
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText("Novembro de 2026 · mostrando 60 de 60 transações");
    expect(itens()).toHaveLength(60);
    expect(screen.getAllByTitle("Compra falsa 50")).toHaveLength(1);
  });

  it("vazio com filtro: 'Nada neste filtro' + limpar", async () => {
    lista = () => pagina([]);
    abrir("/transacoes?mes=2026-11&busca=zzz");
    const titulo = await screen.findByRole("heading", { name: "Nada neste filtro" });
    const vazio = titulo.parentElement as HTMLElement;
    fireEvent.click(within(vazio).getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(window.location.search).toBe("?mes=2026-11"));
  });

  it("sem nenhum extrato: convida a importar", async () => {
    servidor.use(http.get("*/api/v1/meses", () => HttpResponse.json([])));
    abrir();
    await screen.findByRole("heading", { name: "Importe seu primeiro extrato" });
    fireEvent.click(screen.getByRole("button", { name: "Importar extrato" }));
    await screen.findByRole("heading", { level: 1, name: "Importar" });
    expect(pedidos).toHaveLength(0);
  });

  it("erro na lista: mensagem e tentar de novo", async () => {
    let falhar = true;
    lista = () => (falhar ? falha() : pagina(PADRAO));
    abrir();
    await screen.findByRole("alert");
    falhar = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await listaPronta();
  });

  it("carregar mais: 50 por pagina; se a 2a falhar, mantem os itens", async () => {
    const todas = Array.from({ length: 60 }, (_, i) => tx(i + 1));
    let falharPagina2 = true;
    lista = (q) => {
      const n = Number(q.get("pagina"));
      if (n === 2 && falharPagina2) {
        return falha();
      }
      return pagina(todas.slice((n - 1) * 50, n * 50), 60, n);
    };
    abrir();
    await screen.findByText("Novembro de 2026 · mostrando 50 de 60 transações");
    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    await screen.findByText(/Não consegui carregar mais/);
    expect(itens()).toHaveLength(50);
    falharPagina2 = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar carregar mais" }));
    await screen.findByText("Novembro de 2026 · mostrando 60 de 60 transações");
    expect(itens()).toHaveLength(60);
    expect(screen.queryByRole("button", { name: /carregar mais/i })).toBeNull();
  });
});

describe("correcao de categoria", () => {
  function patch(resposta: (corpo: unknown) => Response | Promise<Response>) {
    const corpos: unknown[] = [];
    servidor.use(
      http.patch("*/api/v1/transacoes/:id", async ({ request }) => {
        const corpo = await request.json();
        corpos.push(corpo);
        return resposta(corpo);
      }),
    );
    return corpos;
  }

  function correcao(extra: Partial<Correcao> = {}): Correcao {
    return {
      transacao: tx(4, { categoria_id: 3, origem: "usuario" }),
      regra_criada: true,
      reaplicadas: 3,
      motivo: null,
      ...extra,
    };
  }

  it("abre a folha com a sugestao da IA marcada e 'criar regra' ligado", async () => {
    abrir();
    await listaPronta();
    fireEvent.click(screen.getByRole("button", { name: /PAGAMENTO/ }));
    const folha = screen.getByRole("dialog", { name: "Corrigir categoria" });
    expect(folha.textContent).toContain("A IA sugeriu Transporte, com 42% de confiança");
    expect(
      (within(folha).getByRole("radio", { name: "Transporte" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(within(folha).queryByRole("radio", { name: /Antiga/ })).toBeNull();
    expect(
      (
        within(folha).getByRole("checkbox", {
          name: "Criar regra para as próximas",
        }) as HTMLInputElement
      ).checked,
    ).toBe(true);
  });

  it("salva: botao bloqueado no envio, toast com regra + reaplicadas, invalida painel e lista", async () => {
    let liberar: () => void = () => undefined;
    const corpos = patch(async () => {
      await new Promise<void>((r) => {
        liberar = r;
      });
      return HttpResponse.json(correcao());
    });
    const qc = abrir();
    qc.setQueryData(chaves.resumo("2026-11"), { mes: "2026-11" });
    await listaPronta();
    const pedidosAntes = pedidos.length;

    fireEvent.click(screen.getByRole("button", { name: /Mercado do bairro/ }));
    const folha = screen.getByRole("dialog", { name: "Corrigir categoria" });
    fireEvent.click(within(folha).getByRole("radio", { name: "Transporte" }));
    const salvar = within(folha).getByRole("button", { name: "Salvar categoria" });
    fireEvent.click(salvar);
    await waitFor(() => expect(salvar.getAttribute("aria-disabled")).toBe("true"));
    fireEvent.click(salvar); // duplo clique nao envia de novo
    await waitFor(() => expect(corpos).toHaveLength(1));
    expect(corpos[0]).toEqual({ categoria_id: 3, criar_regra: true });

    await act(async () => liberar());
    await screen.findByText("Categoria salva. Regra criada, 3 transações reaplicadas.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(qc.getQueryState(chaves.resumo("2026-11"))?.isInvalidated).toBe(true);
    await waitFor(() => expect(pedidos.length).toBeGreaterThan(pedidosAntes));
    expect(corpos).toHaveLength(1);
  });

  it("sem 'criar regra' e regra recusada: mostra o motivo", async () => {
    const corpos = patch(() =>
      HttpResponse.json(correcao({ regra_criada: false, reaplicadas: 0, motivo: "generica" })),
    );
    abrir();
    await listaPronta();
    fireEvent.click(screen.getByRole("button", { name: /Ajuste manual/ }));
    const folha = screen.getByRole("dialog");
    fireEvent.click(within(folha).getByRole("radio", { name: "Mercado" }));
    fireEvent.click(within(folha).getByRole("button", { name: "Salvar categoria" }));
    await screen.findByText(/Regra não criada: a descrição é genérica demais/);
    expect(corpos[0]).toEqual({ categoria_id: 1, criar_regra: true });
  });

  it("desligar 'criar regra' manda criar_regra=false", async () => {
    const corpos = patch(() =>
      HttpResponse.json(correcao({ regra_criada: false, reaplicadas: 0 })),
    );
    abrir();
    await listaPronta();
    fireEvent.click(screen.getByRole("button", { name: /Mercado do bairro/ }));
    const folha = screen.getByRole("dialog");
    fireEvent.click(within(folha).getByRole("checkbox"));
    fireEvent.click(within(folha).getByRole("button", { name: "Salvar categoria" }));
    await screen.findByText("Categoria salva.");
    expect(corpos[0]).toEqual({ categoria_id: 1, criar_regra: false });
  });

  it("erro ao salvar: mensagem na folha, que continua aberta", async () => {
    patch(async () => {
      await delay(10);
      return HttpResponse.json(
        { type: "urn:assistente:problema:categoria_invalida", status: 422 },
        { status: 422, headers: { "Content-Type": "application/problem+json" } },
      );
    });
    abrir();
    await listaPronta();
    fireEvent.click(screen.getByRole("button", { name: /Mercado do bairro/ }));
    const folha = screen.getByRole("dialog");
    fireEvent.click(within(folha).getByRole("button", { name: "Salvar categoria" }));
    await within(folha).findByText(/Nada foi alterado/);
    expect(screen.getByRole("dialog")).toBe(folha);
  });

  it("filtra possiveis duplicatas pela URL e pelo checkbox, mostrando o selo e limpando", async () => {
    lista = (q) =>
      q.get("possivel_duplicata") === "true"
        ? pagina([tx(9, { descricao: "Lancamento repetido", possivel_duplicata: true })])
        : pagina(PADRAO);
    abrir("/transacoes?mes=2026-11&duplicatas=1");
    await screen.findByRole("button", { name: /Lancamento repetido/ });
    expect(screen.getByText("Possível duplicata")).toBeTruthy();
    expect(pedidos.at(-1)?.q.get("possivel_duplicata")).toBe("true");
    const check = screen.getByRole("checkbox", {
      name: "Só possíveis duplicatas",
    }) as HTMLInputElement;
    expect(check.checked).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await screen.findByRole("button", { name: /Mercado do bairro/ });
    expect(window.location.search).toBe("?mes=2026-11");
    expect(pedidos.at(-1)?.q.get("possivel_duplicata")).toBeNull();
  });

  it("categoria atual inativa nao vem pre-marcada nem permite salvar ID inativo", async () => {
    lista = () => pagina([tx(10, { descricao: "Gasto antigo", categoria_id: 5 })]);
    abrir();
    await screen.findByRole("button", { name: /Gasto antigo/ });
    fireEvent.click(screen.getByRole("button", { name: /Gasto antigo/ }));
    const folha = screen.getByRole("dialog", { name: "Corrigir categoria" });
    const salvar = within(folha).getByRole("button", {
      name: "Salvar categoria",
    }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    fireEvent.click(within(folha).getByRole("radio", { name: "Mercado" }));
    expect(salvar.disabled).toBe(false);
  });
});

describe("acessibilidade", () => {
  it.each(["claro", "escuro", "bege"])(
    "sem violacoes (axe) com lista e folha, tema %s",
    async (t) => {
      abrir("/transacoes", t);
      await listaPronta();
      expect(document.documentElement.dataset.tema).toBe(t);
      expect(await violacoesAxe()).toEqual([]);
      fireEvent.click(screen.getByRole("button", { name: /PAGAMENTO/ }));
      screen.getByRole("dialog", { name: "Corrigir categoria" });
      expect(await violacoesAxe()).toEqual([]);
    },
  );

  it("sem violacoes no vazio e no esqueleto", async () => {
    lista = async () => {
      await delay("infinite");
      return pagina([]);
    };
    abrir();
    await screen.findByText("Carregando transações");
    expect(await violacoesAxe()).toEqual([]);
  });
});
