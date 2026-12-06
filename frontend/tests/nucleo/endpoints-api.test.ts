/**
 * @vitest-environment node
 *
 * Ambiente Node (o nucleo nao depende de DOM): FormData/File/fetch nativos do Node,
 * sem a mistura jsdom+undici que trava a leitura de multipart. A origem e simulada.
 */
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  criarCliente,
  criarEndpoints,
  ErroApi,
  montarConsulta,
  type PaginaTransacoes,
  type Saude,
  type Tarefa,
} from "../../src/nucleo";

const servidor = setupServer();

beforeAll(() => {
  vi.stubGlobal("location", { href: "http://127.0.0.1:5173/" });
  servidor.listen({ onUnhandledFrame: "error" });
});
afterEach(() => servidor.resetHandlers());
afterAll(() => servidor.close());

const api = criarEndpoints(criarCliente());

interface Capturado {
  metodo: string;
  caminho: string;
  busca: string;
  corpo?: unknown;
}

/** Registra um handler que captura metodo, caminho e query e responde `resposta`. */
function capturar(
  metodo: "get" | "post" | "patch" | "delete",
  rota: string,
  resposta: () => Response,
): Capturado[] {
  const lista: Capturado[] = [];
  servidor.use(
    http[metodo](`*/api/v1${rota}`, async ({ request }) => {
      const url = new URL(request.url);
      const item: Capturado = { metodo: request.method, caminho: url.pathname, busca: url.search };
      const tipo = request.headers.get("content-type") ?? "";
      if (tipo.includes("application/json")) {
        item.corpo = await request.json();
      }
      lista.push(item);
      return resposta();
    }),
  );
  return lista;
}

const vazio = () => new HttpResponse(null, { status: 204 });
const json =
  (v: unknown, status = 200) =>
  () =>
    HttpResponse.json(v as object, { status });

describe("montarConsulta", () => {
  it("omite vazios, ordena chaves e codifica valores", () => {
    expect(montarConsulta({})).toBe("");
    expect(montarConsulta({ b: 2, a: "x y", c: undefined, d: null, e: "" })).toBe("?a=x+y&b=2");
    expect(montarConsulta({ busca: "a&b=c" })).toBe("?busca=a%26b%3Dc");
  });

  it("codifica #, acentos e espaco (o # nao vira fragmento)", () => {
    expect(montarConsulta({ busca: "café #1 pão" })).toBe("?busca=caf%C3%A9+%231+p%C3%A3o");
  });

  it("o servidor recebe o texto de busca intacto", async () => {
    let recebido: { busca: string | null; bruto: string; hash: string } | undefined;
    servidor.use(
      http.get("*/api/v1/transacoes", ({ request }) => {
        const url = new URL(request.url);
        recebido = { busca: url.searchParams.get("busca"), bruto: url.search, hash: url.hash };
        return HttpResponse.json({ itens: [], total: 0, pagina: 1, por_pagina: 50 });
      }),
    );
    await api.transacoes({ busca: "Açaí #2 & café", mes: "2026-03" });
    expect(recebido?.busca).toBe("Açaí #2 & café");
    expect(recebido?.hash).toBe("");
    expect(recebido?.bruto).toBe("?busca=A%C3%A7a%C3%AD+%232+%26+caf%C3%A9&mes=2026-03");
  });
});

describe("endpoints /api/v1", () => {
  it("tipos vem do contrato gerado (nao sao never/any)", () => {
    expectTypeOf<Saude["ia"]>().toEqualTypeOf<"online" | "offline">();
    expectTypeOf<PaginaTransacoes["itens"][number]["id"]>().toEqualTypeOf<number>();
    expectTypeOf<Tarefa["status"]>().toEqualTypeOf<
      "pendente" | "processando" | "concluida" | "falhou"
    >();
  });

  it("GETs simples batem nas rotas certas", async () => {
    const saude = { banco: "ok", ia: "online", tarefas_pendentes: 0 };
    const r1 = capturar("get", "/saude", json(saude));
    const r2 = capturar("get", "/meses", json([]));
    const r3 = capturar("get", "/regras", json([]));
    const r4 = capturar("get", "/contas", json([]));
    const r5 = capturar("get", "/perfis", json({ nomes: ["banco_x"] }));
    const r6 = capturar("get", "/importacoes", json([]));
    await expect(api.saude()).resolves.toEqual(saude);
    await api.meses();
    await api.regras();
    await api.contas();
    await expect(api.perfis()).resolves.toEqual({ nomes: ["banco_x"] });
    await api.importacoes();
    for (const r of [r1, r2, r3, r4, r5, r6]) {
      expect(r).toHaveLength(1);
      expect(r[0]?.metodo).toBe("GET");
      expect(r[0]?.busca).toBe("");
    }
  });

  it("resumo envia mes na query", async () => {
    const r = capturar("get", "/resumo", json({}));
    await api.resumo("2026-03");
    expect(r[0]?.busca).toBe("?mes=2026-03");
  });

  it("transacoes envia filtros e paginacao, sem vazios", async () => {
    const r = capturar(
      "get",
      "/transacoes",
      json({ itens: [], total: 0, pagina: 2, por_pagina: 50 }),
    );
    await api.transacoes({
      mes: "2026-03",
      categoria_id: 7,
      estado: "pendente_revisao",
      sinal: "debito",
      busca: "mercado",
      pagina: 2,
      por_pagina: 50,
    });
    await api.transacoes({ busca: "", mes: null });
    const p = new URLSearchParams(r[0]?.busca);
    expect(Object.fromEntries(p)).toEqual({
      mes: "2026-03",
      categoria_id: "7",
      estado: "pendente_revisao",
      sinal: "debito",
      busca: "mercado",
      pagina: "2",
      por_pagina: "50",
    });
    expect(r[1]?.busca).toBe("");
  });

  it("corrigirTransacao faz PATCH com categoria_id e criar_regra", async () => {
    const r = capturar("patch", "/transacoes/:id", json({}));
    await api.corrigirTransacao(42, { categoria_id: 3, criar_regra: false });
    expect(r[0]).toEqual({
      metodo: "PATCH",
      caminho: "/api/v1/transacoes/42",
      busca: "",
      corpo: { categoria_id: 3, criar_regra: false },
    });
  });

  it("rejeita id invalido sem fazer requisicao", () => {
    expect(() => api.corrigirTransacao(0, { categoria_id: 1 })).toThrow(RangeError);
    expect(() => api.excluirRegra(1.5)).toThrow(RangeError);
    expect(() => api.desfazerImportacao(Number.NaN)).toThrow(RangeError);
  });

  it("categorias: listar (incluir_inativas), criar, atualizar, excluir com mover_para", async () => {
    const lista = capturar("get", "/categorias", json([]));
    const criar = capturar("post", "/categorias", json({ id: 9 }, 201));
    const atualizar = capturar("patch", "/categorias/:id", json({ id: 9 }));
    const excluir = capturar("delete", "/categorias/:id", vazio);

    await api.categorias();
    await api.categorias(true);
    await api.criarCategoria({ nome: "Pets", tipo: "saida" });
    await api.atualizarCategoria(9, { ativa: false });
    await expect(api.excluirCategoria(9, 2)).resolves.toBeUndefined();
    await api.excluirCategoria(10);

    expect(lista.map((x) => x.busca)).toEqual(["", "?incluir_inativas=true"]);
    expect(criar[0]?.corpo).toEqual({ nome: "Pets", tipo: "saida" });
    expect(atualizar[0]).toMatchObject({
      caminho: "/api/v1/categorias/9",
      corpo: { ativa: false },
    });
    expect(excluir.map((x) => `${x.metodo} ${x.caminho}${x.busca}`)).toEqual([
      "DELETE /api/v1/categorias/9?mover_para=2",
      "DELETE /api/v1/categorias/10",
    ]);
  });

  it("regras: atualizar ativa e excluir", async () => {
    const atualizar = capturar("patch", "/regras/:id", json({ id: 5 }));
    const excluir = capturar("delete", "/regras/:id", vazio);
    await api.atualizarRegra(5, false);
    await api.excluirRegra(5);
    expect(atualizar[0]).toMatchObject({ caminho: "/api/v1/regras/5", corpo: { ativa: false } });
    expect(excluir[0]?.caminho).toBe("/api/v1/regras/5");
  });

  it("pessoas e convites: rotas de admin certas, sem corpo onde nao ha", async () => {
    const CODIGO = {
      id: 3,
      codigo: "ABCD-EFGH-JKMN",
      link: "x#y",
      expira_em: "2026-12-06T10:00:00Z",
    };
    const listarConvites = capturar("get", "/convites", json([]));
    const criarConvite = capturar("post", "/convites", json(CODIGO, 201));
    const revogar = capturar("delete", "/convites/:id", vazio);
    const listarPessoas = capturar("get", "/usuarios", json([]));
    const alterar = capturar("patch", "/usuarios/:id", json({ id: 2 }));
    const redefinir = capturar("post", "/usuarios/:id/redefinicao", json(CODIGO, 201));
    await api.convites();
    expect(await api.criarConvite()).toEqual(CODIGO);
    await api.revogarConvite(3);
    await api.pessoas();
    await api.alterarPessoa(2, { estado: "desativado" });
    expect(await api.gerarRedefinicao(2)).toEqual(CODIGO);
    expect(listarConvites).toHaveLength(1);
    expect(criarConvite[0]).toMatchObject({ metodo: "POST", caminho: "/api/v1/convites" });
    expect(criarConvite[0]?.corpo).toBeUndefined();
    expect(revogar[0]).toMatchObject({ metodo: "DELETE", caminho: "/api/v1/convites/3" });
    expect(listarPessoas[0]?.caminho).toBe("/api/v1/usuarios");
    expect(alterar[0]).toMatchObject({
      caminho: "/api/v1/usuarios/2",
      corpo: { estado: "desativado" },
    });
    expect(redefinir[0]).toMatchObject({
      metodo: "POST",
      caminho: "/api/v1/usuarios/2/redefinicao",
    });
    expect(() => api.alterarPessoa(0, { papel: "admin" })).toThrow(RangeError);
  });

  it("importar envia multipart com arquivo, perfil e conta_apelido", async () => {
    let campos: Record<string, string> = {};
    let tipo = "";
    servidor.use(
      http.post("*/api/v1/importacoes", async ({ request }) => {
        tipo = request.headers.get("content-type") ?? "";
        const form = await request.formData();
        const arquivo = form.get("arquivo");
        campos = {
          perfil: String(form.get("perfil")),
          conta_apelido: String(form.get("conta_apelido")),
          nome: arquivo instanceof File ? arquivo.name : "?",
          conteudo: arquivo instanceof File ? await arquivo.text() : "?",
        };
        return HttpResponse.json({ importacao_id: 1 }, { status: 201 });
      }),
    );
    const arquivo = new File(["data;valor\n"], "extrato.csv", { type: "text/csv" });
    await api.importar({ arquivo, perfil: "banco_x", conta_apelido: "corrente" });
    expect(tipo).toMatch(/^multipart\/form-data; boundary=/);
    expect(campos).toEqual({
      perfil: "banco_x",
      conta_apelido: "corrente",
      nome: "extrato.csv",
      conteudo: "data;valor\n",
    });
  });

  it("importar sem perfil/conta (OFX) nao envia campos vazios", async () => {
    let chaves: string[] = [];
    servidor.use(
      http.post("*/api/v1/importacoes", async ({ request }) => {
        chaves = [...(await request.formData()).keys()];
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    await api.importar({ arquivo: new Blob(["<OFX>"]), perfil: "" });
    expect(chaves).toEqual(["arquivo"]);
  });

  it("desfazerImportacao, tarefas (status) e reprocessar", async () => {
    const desfazer = capturar("delete", "/importacoes/:id", vazio);
    const tarefas = capturar("get", "/tarefas", json([]));
    const repro = capturar("post", "/classificacao/reprocessar", json({ enfileiradas: 3 }, 202));
    await api.desfazerImportacao(8);
    await api.tarefas();
    await api.tarefas({ status: "pendente" });
    await expect(api.reprocessar()).resolves.toEqual({ enfileiradas: 3 });
    await api.reprocessar(true);
    expect(desfazer[0]?.caminho).toBe("/api/v1/importacoes/8");
    expect(tarefas.map((x) => x.busca)).toEqual(["", "?status=pendente"]);
    expect(repro.map((x) => `${x.metodo} ${x.busca}`)).toEqual([
      "POST ",
      "POST ?incluir_revisao=true",
    ]);
  });

  it("repassa AbortSignal: abortar cancela a requisicao", async () => {
    servidor.use(
      http.get("*/api/v1/meses", async () => {
        await new Promise((r) => setTimeout(r, 1_000));
        return HttpResponse.json([]);
      }),
    );
    const controle = new AbortController();
    const promessa = api.meses({ signal: controle.signal });
    controle.abort();
    await expect(promessa).rejects.toMatchObject({ codigo: "cancelado" });
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
  });

  it("signal ja abortado nao chega a chamar fetch", async () => {
    const espiao = vi.fn<typeof fetch>();
    const local = criarEndpoints(criarCliente({ fetch: espiao }));
    const controle = new AbortController();
    controle.abort();
    await expect(local.tarefas({}, { signal: controle.signal })).rejects.toMatchObject({
      codigo: "cancelado",
    });
    await expect(
      local.importar({ arquivo: new Blob(["x"]) }, { signal: controle.signal }),
    ).rejects.toMatchObject({ codigo: "cancelado" });
    expect(espiao).not.toHaveBeenCalled();
  });

  it("nao escreve no console (nem payload) em sucesso ou erro", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    servidor.use(
      http.patch("*/api/v1/transacoes/:id", () =>
        HttpResponse.json(
          { type: "urn:assistente:problema:validacao", detail: "MERCADO-SEGREDO" },
          { status: 422, headers: { "Content-Type": "application/problem+json" } },
        ),
      ),
    );
    const erro = await api.corrigirTransacao(1, { categoria_id: 2 }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroApi);
    expect(JSON.stringify(erro)).not.toContain("MERCADO-SEGREDO");
    for (const e of espioes) {
      expect(e).not.toHaveBeenCalled();
    }
  });
});
