/**
 * Tela Pessoas (RF-07/RF-08/RF-12 parte 2) com API simulada (MSW).
 * Logins, nomes e codigos sao FICTICIOS.
 */
import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  type ArmazenamentoTema,
  CHAVE_TEMA,
  type CodigoCriado,
  type Convite,
  criarCliente,
  type Pessoa,
} from "../../../../src/nucleo";
import { App } from "../../../../src/ui/app/App";
import { violacoesAxe } from "../../axe";

const ADMIN = { id: 1, login: "ana", nome: "Ana", papel: "admin" as const };
const MEMBRO = { id: 2, login: "bia", nome: "Bia", papel: "membro" as const };

const PESSOAS: Pessoa[] = [
  {
    id: 1,
    login: "ana",
    nome: "Ana",
    papel: "admin",
    estado: "ativo",
    criado_em: "2026-12-01T10:00:00Z",
    ultimo_acesso_dia: "2026-12-05",
  },
  {
    id: 2,
    login: "bia",
    nome: "Bia",
    papel: "membro",
    estado: "ativo",
    criado_em: "2026-12-02T10:00:00Z",
    ultimo_acesso_dia: null,
  },
  {
    id: 3,
    login: "caio",
    nome: null,
    papel: "membro",
    estado: "desativado",
    criado_em: "2026-12-03T10:00:00Z",
    ultimo_acesso_dia: "2026-12-04",
  },
];

const CONVITES: Convite[] = [
  { id: 7, criado_em: "2026-12-05T12:00:00Z", expira_em: "2026-12-06T12:00:00Z" },
];

const CONVITE_NOVO: CodigoCriado = {
  id: 8,
  codigo: "K7QM-2XRT-9VWP",
  link: "http://127.0.0.1:8000/convite#K7QM-2XRT-9VWP",
  expira_em: "2026-12-06T15:00:00Z",
};

const REDEFINICAO: CodigoCriado = {
  id: 4,
  codigo: "M3NP-8QRS-T4VW",
  link: "http://127.0.0.1:8000/redefinir#M3NP-8QRS-T4VW",
  expira_em: "2026-12-05T15:30:00Z",
};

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

interface Pedido {
  readonly metodo: string;
  readonly caminho: string;
  readonly corpo?: unknown;
}

interface Cenario {
  eu: () => Response;
  pessoas: () => Response | Promise<Response>;
  convites: () => Response | Promise<Response>;
  alterar: () => Response;
}

let pedidos: Pedido[] = [];
let cenario: Cenario;

function cenarioPadrao(): Cenario {
  return {
    eu: () => HttpResponse.json(ADMIN),
    pessoas: () => HttpResponse.json(PESSOAS),
    convites: () => HttpResponse.json(CONVITES),
    alterar: () => HttpResponse.json(PESSOAS[1]),
  };
}

const servidor = setupServer(
  http.all("*/api/v1/*", async ({ request }) => {
    const url = new URL(request.url);
    const caminho = url.pathname.replace("/api/v1", "");
    const tipo = request.headers.get("content-type") ?? "";
    pedidos.push({
      metodo: request.method,
      caminho,
      ...(tipo.includes("json") ? { corpo: await request.json() } : {}),
    });
    const m = request.method;
    if (caminho === "/eu") {
      return cenario.eu();
    }
    if (caminho === "/acesso/estado") {
      return HttpResponse.json({ configurado: true });
    }
    if (caminho === "/saude") {
      return HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 });
    }
    if (caminho === "/usuarios" && m === "GET") {
      return cenario.pessoas();
    }
    if (caminho === "/convites" && m === "GET") {
      return cenario.convites();
    }
    if (caminho === "/convites" && m === "POST") {
      return HttpResponse.json(CONVITE_NOVO, { status: 201 });
    }
    if (/^\/convites\/\d+$/.test(caminho) && m === "DELETE") {
      return new HttpResponse(null, { status: 204 });
    }
    if (/^\/usuarios\/\d+$/.test(caminho) && m === "PATCH") {
      return cenario.alterar();
    }
    if (/^\/usuarios\/\d+\/redefinicao$/.test(caminho) && m === "POST") {
      return HttpResponse.json(REDEFINICAO, { status: 201 });
    }
    if (m === "GET") {
      return HttpResponse.json([]);
    }
    return new HttpResponse(null, { status: 204 });
  }),
);

const escrito: string[] = [];

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  pedidos = [];
  escrito.length = 0;
  cenario = cenarioPadrao();
  document.documentElement.lang = "pt-BR";
  window.localStorage.clear();
  window.sessionStorage.clear();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: (t: string) => {
        escrito.push(t);
        return Promise.resolve();
      },
    },
  });
});
afterEach(() => {
  servidor.resetHandlers();
  Reflect.deleteProperty(navigator, "clipboard");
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

function abrir(caminho = "/pessoas", tema?: string) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  render(<App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(tema)} />);
  return consultas;
}

const regiao = (nome: string) => screen.findByRole("region", { name: nome });
const pedidosDe = (caminho: string | RegExp, metodo = "GET") =>
  pedidos.filter(
    (p) =>
      p.metodo === metodo &&
      (typeof caminho === "string" ? p.caminho === caminho : caminho.test(p.caminho)),
  );

async function listaPessoas() {
  const r = await regiao("Pessoas da casa");
  await within(r).findAllByRole("listitem");
  return r;
}

/** Linha da pessoa pelo nome visivel (os botoes repetem o nome so para leitor de tela). */
function itemDe(lista: HTMLElement, nome: string): HTMLElement {
  const item = within(lista)
    .getAllByRole("listitem")
    .find((li) => li.textContent?.startsWith(nome));
  if (item === undefined) {
    throw new Error(`sem item para ${nome}`);
  }
  return item;
}

// ------------------------------------------------------------------ acesso a tela

describe("Pessoas: so administradores", () => {
  it("membro nao ve o item no menu da conta", async () => {
    cenario.eu = () => HttpResponse.json(MEMBRO);
    abrir("/");
    fireEvent.click(await screen.findByRole("button", { name: "Conta de Bia" }));
    const folha = await screen.findByRole("dialog", { name: "Sua conta" });
    expect(within(folha).getByRole("link", { name: "Conta" })).toBeTruthy();
    expect(within(folha).queryByRole("link", { name: "Pessoas" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Pessoas" })).toBeNull();
  });

  it("membro pela URL ve 'So administradores' e nenhuma consulta de admin sai", async () => {
    cenario.eu = () => HttpResponse.json(MEMBRO);
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Só administradores" });
    expect(screen.getByRole("heading", { level: 1, name: "Pessoas" })).toBeTruthy();
    expect(pedidosDe("/usuarios")).toEqual([]);
    expect(pedidosDe("/convites")).toEqual([]);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("admin ve o item Pessoas no menu da conta e chega na tela", async () => {
    abrir("/");
    fireEvent.click(await screen.findByRole("button", { name: "Conta de Ana" }));
    const folha = await screen.findByRole("dialog", { name: "Sua conta" });
    fireEvent.click(within(folha).getByRole("link", { name: "Pessoas" }));
    await screen.findByRole("heading", { level: 1, name: "Pessoas" });
    await listaPessoas();
  });

  it("papel perdido com a tela aberta (403 so_admin): a tela se recolhe", async () => {
    let papel: "admin" | "membro" = "admin";
    cenario.eu = () => HttpResponse.json({ ...ADMIN, papel });
    cenario.pessoas = () => {
      papel = "membro";
      return problema(403, "so_admin");
    };
    const consultas = abrir();
    await screen.findByRole("heading", { level: 2, name: "Só administradores" });
    expect(document.body.textContent).not.toContain("segredo do servidor");
    await waitFor(() =>
      expect(consultas.getQueryCache().find({ queryKey: ["pessoas"] })).toBeUndefined(),
    );
  });
});

// ------------------------------------------------------------------ estados

describe("Pessoas: estados", () => {
  it("carregando: skeleton com aviso para leitor de tela", async () => {
    cenario.pessoas = () => new Promise<Response>(() => undefined);
    abrir();
    await screen.findByText("Carregando as pessoas");
    expect(document.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("populado: nome (ou login), papel, estado e ultimo acesso; voce marcado", async () => {
    abrir();
    const lista = await listaPessoas();
    const ana = itemDe(lista, "Ana");
    expect(ana.textContent).toContain("(você)");
    expect(ana.textContent).toContain("Administra");
    expect(ana.textContent).toContain("Último acesso em 05/12/2026");
    const bia = itemDe(lista, "Bia");
    expect(bia.textContent).toContain("Membro");
    expect(bia.textContent).toContain("Ainda não entrou");
    const caio = itemDe(lista, "caio");
    expect(caio.textContent).toContain("Desativada");
    expect(within(caio).getByRole("button", { name: "Reativar caio" })).toBeTruthy();
    // Para si mesma: sem desativar nem codigo de redefinicao (isso fica na Conta).
    expect(within(ana).queryByRole("button", { name: /Desativar/ })).toBeNull();
    expect(within(ana).queryByRole("button", { name: /redefinição/ })).toBeNull();
  });

  it("convites: lista os pendentes com quando vencem", async () => {
    abrir();
    const r = await regiao("Convites pendentes");
    await within(r).findByRole("button", { name: /Revogar o convite de/ });
    expect(r.textContent).toContain("Vale até");
  });

  it("convites: vazio explica", async () => {
    cenario.convites = () => HttpResponse.json([]);
    abrir();
    const r = await regiao("Convites pendentes");
    await within(r).findByText(/Nenhum convite pendente/);
  });

  it("so voce na casa: convida a chamar mais alguem", async () => {
    cenario.pessoas = () => HttpResponse.json([PESSOAS[0]]);
    abrir();
    const r = await listaPessoas();
    expect(r.textContent).toContain("Por enquanto só você usa o assistente");
  });

  it("erro: mensagem amigavel e tentar de novo", async () => {
    let falhar = true;
    cenario.pessoas = () => (falhar ? problema(500, "erro_interno") : HttpResponse.json(PESSOAS));
    abrir();
    const r = await regiao("Pessoas da casa");
    const alerta = await within(r).findByRole("alert");
    expect(alerta.textContent).toContain("Não consegui carregar as pessoas");
    expect(document.body.textContent).not.toContain("segredo do servidor");
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));
    await within(r).findAllByRole("listitem");
  });

  it("offline: acoes pausadas", async () => {
    abrir();
    const lista = await listaPessoas();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Gerar convite" }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    const bia = itemDe(lista, "Bia");
    expect(
      (within(bia).getByRole("button", { name: "Desativar Bia" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

// ------------------------------------------------------------------ convites

describe("Pessoas: convidar", () => {
  it("mostra codigo e link uma vez, copia e descarta sem guardar no navegador", async () => {
    abrir();
    await listaPessoas();
    fireEvent.click(screen.getByRole("button", { name: "Gerar convite" }));
    const painel = await screen.findByRole("region", { name: "Convite pronto" });
    expect(pedidosDe("/convites", "POST")).toHaveLength(1);
    expect(within(painel).getByText(CONVITE_NOVO.codigo)).toBeTruthy();
    expect(painel.textContent).toContain("não será mostrado de novo");
    const link = within(painel).getByRole("textbox", { name: "Link" }) as HTMLInputElement;
    expect(link.value).toBe(CONVITE_NOVO.link);
    expect(link.readOnly).toBe(true);
    // O foco vai para o titulo do painel (anunciado ao leitor de tela).
    expect(document.activeElement?.textContent).toBe("Convite pronto");

    fireEvent.click(within(painel).getByRole("button", { name: "Copiar link" }));
    await within(painel).findByText("Link copiado.");
    fireEvent.click(within(painel).getByRole("button", { name: "Copiar código" }));
    await within(painel).findByText("Código copiado.");
    expect(escrito).toEqual([CONVITE_NOVO.link, CONVITE_NOVO.codigo]);

    fireEvent.click(within(painel).getByRole("button", { name: "Pronto, já copiei" }));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Convite pronto" })).toBeNull(),
    );
    expect(document.body.textContent).not.toContain(CONVITE_NOVO.codigo);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    // A lista de convites pendentes foi recarregada.
    await waitFor(() => expect(pedidosDe("/convites").length).toBeGreaterThan(1));
  });

  it("sem area de transferencia: explica como copiar e seleciona o link", async () => {
    Reflect.deleteProperty(navigator, "clipboard");
    abrir();
    await listaPessoas();
    fireEvent.click(screen.getByRole("button", { name: "Gerar convite" }));
    const painel = await screen.findByRole("region", { name: "Convite pronto" });
    fireEvent.click(within(painel).getByRole("button", { name: "Copiar link" }));
    await within(painel).findByText(/Não consegui copiar/);
    expect(document.activeElement).toBe(within(painel).getByRole("textbox", { name: "Link" }));
  });

  it("revogar pede confirmacao e so entao envia o DELETE", async () => {
    abrir();
    const r = await regiao("Convites pendentes");
    fireEvent.click(await within(r).findByRole("button", { name: /Revogar o convite de/ }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Revogar este convite?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(pedidosDe(/^\/convites\/7$/, "DELETE")).toEqual([]);

    fireEvent.click(within(r).getByRole("button", { name: /Revogar o convite de/ }));
    const deNovo = await screen.findByRole("alertdialog", { name: "Revogar este convite?" });
    fireEvent.click(within(deNovo).getByRole("button", { name: "Revogar convite" }));
    await waitFor(() => expect(pedidosDe(/^\/convites\/7$/, "DELETE")).toHaveLength(1));
    await screen.findByText(/Convite revogado/);
  });
});

// ------------------------------------------------------------------ gestao

describe("Pessoas: papel, estado e redefinicao", () => {
  it("desativar pede confirmacao; cancelar nao envia nada", async () => {
    abrir();
    const lista = await listaPessoas();
    const bia = itemDe(lista, "Bia");
    fireEvent.click(within(bia).getByRole("button", { name: "Desativar Bia" }));
    let dialogo = await screen.findByRole("alertdialog", { name: "Desativar o acesso de Bia?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(pedidosDe(/^\/usuarios\/2$/, "PATCH")).toEqual([]);

    fireEvent.click(within(bia).getByRole("button", { name: "Desativar Bia" }));
    dialogo = await screen.findByRole("alertdialog", { name: "Desativar o acesso de Bia?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Desativar acesso" }));
    await waitFor(() =>
      expect(pedidosDe(/^\/usuarios\/2$/, "PATCH")).toEqual([
        { metodo: "PATCH", caminho: "/usuarios/2", corpo: { estado: "desativado" } },
      ]),
    );
    await screen.findByText(/Acesso de Bia desativado/);
  });

  it("tornar administrador envia o papel sem dialogo", async () => {
    abrir();
    const lista = await listaPessoas();
    fireEvent.click(
      within(itemDe(lista, "Bia")).getByRole("button", { name: "Tornar administrador Bia" }),
    );
    await waitFor(() =>
      expect(pedidosDe(/^\/usuarios\/2$/, "PATCH")[0]?.corpo).toEqual({ papel: "admin" }),
    );
  });

  it("ultimo_admin (409) aparece como mensagem clara, sem quebrar a tela", async () => {
    cenario.alterar = () => problema(409, "ultimo_admin");
    abrir();
    const lista = await listaPessoas();
    const ana = itemDe(lista, "Ana");
    fireEvent.click(within(ana).getByRole("button", { name: "Tornar membro (você)" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Deixar de administrar?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Tornar-me membro" }));
    const alerta = await within(ana).findByRole("alert");
    expect(alerta.textContent).toContain("pelo menos uma pessoa que administre");
    expect(document.body.textContent).not.toContain("segredo do servidor");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Pessoas" })).toBeTruthy();
    expect(itemDe(lista, "Bia")).toBeTruthy();
  });

  it("codigo de redefinicao: mostrado uma vez na linha da pessoa", async () => {
    abrir();
    const lista = await listaPessoas();
    const bia = itemDe(lista, "Bia");
    fireEvent.click(within(bia).getByRole("button", { name: "Gerar código de redefinição Bia" }));
    const painel = await within(bia).findByRole("region", {
      name: "Código de redefinição para Bia",
    });
    expect(pedidosDe(/^\/usuarios\/2\/redefinicao$/, "POST")).toHaveLength(1);
    expect(within(painel).getByText(REDEFINICAO.codigo)).toBeTruthy();
    expect(painel.textContent).toContain("30 minutos");
    expect((within(painel).getByRole("textbox", { name: "Link" }) as HTMLInputElement).value).toBe(
      REDEFINICAO.link,
    );
    fireEvent.click(within(painel).getByRole("button", { name: "Pronto, já copiei" }));
    await waitFor(() => expect(document.body.textContent).not.toContain(REDEFINICAO.codigo));
    // O foco volta ao botao que gerou o codigo (nao ao primeiro botao da linha).
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(bia).getByRole("button", { name: "Gerar código de redefinição Bia" }),
      ),
    );
  });

  it("copia do codigo falhou: campo selecionavel com o codigo", async () => {
    Reflect.deleteProperty(navigator, "clipboard");
    abrir();
    const lista = await listaPessoas();
    const bia = itemDe(lista, "Bia");
    fireEvent.click(within(bia).getByRole("button", { name: "Gerar código de redefinição Bia" }));
    const painel = await within(bia).findByRole("region", {
      name: "Código de redefinição para Bia",
    });
    expect(within(painel).queryByRole("textbox", { name: "Código para copiar" })).toBeNull();
    fireEvent.click(within(painel).getByRole("button", { name: "Copiar código" }));
    await within(painel).findByText(/Selecione o código no campo acima/);
    const campo = within(painel).getByRole("textbox", {
      name: "Código para copiar",
    }) as HTMLInputElement;
    expect(campo.value).toBe(REDEFINICAO.codigo);
    expect(campo.readOnly).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(campo));
  });

  it("dialogo fechando mantem o ultimo texto durante a animacao de saida", async () => {
    abrir();
    const lista = await listaPessoas();
    fireEvent.click(within(itemDe(lista, "Bia")).getByRole("button", { name: "Desativar Bia" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Desativar o acesso de Bia?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    // Ainda montado (fase de saida), mas sem perder o titulo, a descricao e o botao.
    const saindo = document.querySelector('[data-fase="saindo"] [role="alertdialog"]');
    expect(saindo).not.toBeNull();
    expect(saindo?.querySelector("h2")?.textContent).toBe("Desativar o acesso de Bia?");
    expect(saindo?.textContent).toContain("Desativar acesso");
  });

  it("rebaixar a si mesma: remove do cache as listas de admin", async () => {
    let papel: "admin" | "membro" = "admin";
    cenario.eu = () => HttpResponse.json({ ...ADMIN, papel });
    cenario.alterar = () => {
      papel = "membro";
      return HttpResponse.json({ ...PESSOAS[0], papel: "membro" });
    };
    const consultas = abrir();
    const lista = await listaPessoas();
    await regiao("Convites pendentes");
    await waitFor(() => expect(consultas.getQueryData(["convites"])).toBeDefined());
    fireEvent.click(
      within(itemDe(lista, "Ana")).getByRole("button", { name: "Tornar membro (você)" }),
    );
    const dialogo = await screen.findByRole("alertdialog", { name: "Deixar de administrar?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Tornar-me membro" }));
    await screen.findByRole("heading", { level: 2, name: "Só administradores" });
    await waitFor(() => {
      expect(consultas.getQueryData(["pessoas"])).toBeUndefined();
      expect(consultas.getQueryData(["convites"])).toBeUndefined();
    });
  });
});

// ------------------------------------------------------------------ acessibilidade

describe("Pessoas: acessibilidade", () => {
  it.each(["claro", "escuro", "bege"])("sem violacoes (tema %s)", async (tema) => {
    abrir("/pessoas", tema);
    await listaPessoas();
    await within(await regiao("Convites pendentes")).findByRole("button", { name: /Revogar/ });
    expect(document.documentElement.dataset.tema).toBe(tema);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes com o codigo na tela e com erro de ultimo_admin", async () => {
    cenario.alterar = () => problema(409, "ultimo_admin");
    abrir();
    const lista = await listaPessoas();
    fireEvent.click(screen.getByRole("button", { name: "Gerar convite" }));
    await screen.findByRole("region", { name: "Convite pronto" });
    fireEvent.click(
      within(itemDe(lista, "Bia")).getByRole("button", { name: "Tornar administrador Bia" }),
    );
    await within(itemDe(lista, "Bia")).findByRole("alert");
    expect(await violacoesAxe()).toEqual([]);
  });
});
