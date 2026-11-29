import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import type { ReactNode } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { chaves, criarCliente } from "../../src/nucleo";
import { ContextoCliente } from "../../src/ui/app/contexto";
import {
  POR_PAGINA_TRANSACOES,
  useCorrigirTransacao,
  useImportacoes,
  useMeses,
  useSaude,
  useTarefas,
  useTransacoes,
} from "../../src/ui/hooks";

const servidor = setupServer();

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  servidor.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => servidor.close());

function montar() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, gcTime: Number.POSITIVE_INFINITY } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provedores qc={qc}>{children}</Provedores>
  );
  return { qc, wrapper };
}

const CLIENTE = criarCliente();

function Provedores({ qc, children }: { qc: QueryClient; children: ReactNode }) {
  return (
    <ContextoCliente.Provider value={CLIENTE}>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </ContextoCliente.Provider>
  );
}

function contador(rota: string, resposta: (n: number) => Response) {
  const estado = { n: 0 };
  servidor.use(
    http.get(`*/api/v1${rota}`, () => {
      estado.n += 1;
      return resposta(estado.n);
    }),
  );
  return estado;
}

/** Da tempo (real) para uma requisicao disparada pelo intervalo chegar ao MSW. */
const esperarRede = () => new Promise((r) => setTimeout(r, 100));

const problema = (status: number) =>
  HttpResponse.json(
    { type: "urn:assistente:problema:validacao", status },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

describe("hooks de consulta", () => {
  it("useSaude busca /saude e liga refetchOnWindowFocus", async () => {
    contador("/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "offline", tarefas_pendentes: 2 }),
    );
    const { qc, wrapper } = montar();
    const { result } = renderHook(() => useSaude(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.ia).toBe("offline");
    const consulta = qc.getQueryCache().find({ queryKey: chaves.saude() });
    expect(consulta?.observers[0]?.options.refetchOnWindowFocus).toBe(true);
  });

  it("nao repete 4xx (422), mas repete 429", async () => {
    const meses = contador("/meses", () => problema(422));
    const { wrapper } = montar();
    const { result } = renderHook(() => useMeses(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(meses.n).toBe(1);

    const imp = contador("/importacoes", (n) => (n === 1 ? problema(429) : HttpResponse.json([])));
    const r2 = renderHook(() => useImportacoes(), { wrapper: montar().wrapper });
    await waitFor(() => expect(r2.result.current.isSuccess).toBe(true));
    expect(imp.n).toBe(2);
  });

  it("useTransacoes pagina de 50 em 50 ate o total", async () => {
    const paginas: string[] = [];
    servidor.use(
      http.get("*/api/v1/transacoes", ({ request }) => {
        const url = new URL(request.url);
        paginas.push(url.search);
        const pagina = Number(url.searchParams.get("pagina"));
        return HttpResponse.json({ itens: [], total: 60, pagina, por_pagina: 50 });
      }),
    );
    const { wrapper } = montar();
    const { result } = renderHook(() => useTransacoes({ mes: "2026-03" }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);
    await act(() => result.current.fetchNextPage());
    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(POR_PAGINA_TRANSACOES).toBe(50);
    expect(paginas).toEqual([
      "?mes=2026-03&pagina=1&por_pagina=50",
      "?mes=2026-03&pagina=2&por_pagina=50",
    ]);
  });
});

describe("polling de tarefas", () => {
  it("repete a cada 3 s enquanto ha pendentes e para quando terminam", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tarefas = contador("/tarefas", (n) =>
      HttpResponse.json([
        {
          id: 1,
          tipo: "classificar",
          status: n === 1 ? "pendente" : "concluida",
          tentativas: 1,
          erro: null,
          itens: 10,
        },
      ]),
    );
    const { wrapper } = montar();
    const { result } = renderHook(() => useTarefas(), { wrapper });
    await vi.waitFor(() => expect(result.current.data?.[0]?.status).toBe("pendente"));
    expect(tarefas.n).toBe(1);

    await act(async () => {
      vi.advanceTimersByTime(3_000);
    });
    await vi.waitFor(() => expect(result.current.data?.[0]?.status).toBe("concluida"));
    expect(tarefas.n).toBe(2);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await esperarRede();
    });
    expect(tarefas.n).toBe(2);
  });

  it("sem pendentes desde o inicio nao faz polling", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const tarefas = contador("/tarefas", () => HttpResponse.json([]));
    const { wrapper } = montar();
    const { result } = renderHook(() => useTarefas(), { wrapper });
    await vi.waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(async () => {
      vi.advanceTimersByTime(20_000);
      await esperarRede();
    });
    expect(tarefas.n).toBe(1);
  });
});

describe("mutations aplicam as regras de invalidacao", () => {
  it("corrigir transacao invalida resumo, meses e transacoes (e nao categorias)", async () => {
    servidor.use(
      http.patch("*/api/v1/transacoes/:id", () =>
        HttpResponse.json({ transacao: {}, regra_criada: true, reaplicadas: 0, motivo: null }),
      ),
    );
    const meses = contador("/meses", () => HttpResponse.json([]));
    const { qc, wrapper } = montar();
    qc.setQueryData(chaves.resumo("2026-03"), {});
    qc.setQueryData(chaves.transacoes({ mes: "2026-03" }), { pages: [], pageParams: [] });
    qc.setQueryData(chaves.categorias(), []);

    const ativo = renderHook(() => useMeses(), { wrapper });
    await waitFor(() => expect(ativo.result.current.isSuccess).toBe(true));
    expect(meses.n).toBe(1);

    const { result } = renderHook(() => useCorrigirTransacao(), { wrapper });
    await act(() =>
      result.current.mutateAsync({
        transacaoId: 5,
        entrada: { categoria_id: 2, criar_regra: true },
      }),
    );

    expect(qc.getQueryState(chaves.resumo("2026-03"))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(chaves.transacoes({ mes: "2026-03" }))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(chaves.categorias())?.isInvalidated).toBe(false);
    // Consulta ativa e refeita na hora.
    await waitFor(() => expect(meses.n).toBe(2));
  });

  it("erro na correcao nao invalida nada", async () => {
    servidor.use(http.patch("*/api/v1/transacoes/:id", () => problema(404)));
    const { qc, wrapper } = montar();
    qc.setQueryData(chaves.resumo("2026-03"), {});
    const { result } = renderHook(() => useCorrigirTransacao(), { wrapper });
    await act(async () => {
      await result.current
        .mutateAsync({ transacaoId: 5, entrada: { categoria_id: 2 } })
        .catch(() => undefined);
    });
    expect(result.current.isError).toBe(true);
    expect(qc.getQueryState(chaves.resumo("2026-03"))?.isInvalidated).toBe(false);
  });
});
