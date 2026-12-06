/**
 * Telas de acesso, Conta e guarda de sessao (RF-12 parte 1) com API simulada (MSW).
 * Logins, nomes, senhas e codigos sao FICTICIOS.
 */
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type ArmazenamentoTema, CHAVE_TEMA, criarCliente } from "../../../../src/nucleo";
import { App } from "../../../../src/ui/app/App";
import { ProvedorAvisos } from "../../../../src/ui/app/avisos";
import { ContextoCliente } from "../../../../src/ui/app/contexto";
import { PrimeiroAcesso } from "../../../../src/ui/telas/acesso";
import { violacoesAxe } from "../../axe";

const SENHA = "senha-ficticia-123";
const EU = { id: 1, login: "ana", nome: "Ana", papel: "admin" as const };

const problema = (status: number, codigo: string, cabecalhos: Record<string, string> = {}) =>
  HttpResponse.json(
    { type: `urn:assistente:problema:${codigo}`, title: "x", status, detail: "detalhe" },
    { status, headers: { "Content-Type": "application/problem+json", ...cabecalhos } },
  );
const vazio = () => new HttpResponse(null, { status: 204 });

interface Pedido {
  readonly metodo: string;
  readonly caminho: string;
  readonly corpo?: unknown;
}
let pedidos: Pedido[] = [];
let configurado = true;
let eu: () => Response = () => HttpResponse.json(EU);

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
    if (caminho === "/acesso/estado") {
      return HttpResponse.json({ configurado });
    }
    if (caminho === "/eu" && request.method === "GET") {
      return eu();
    }
    if (caminho === "/saude") {
      return HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 });
    }
    if (request.method !== "GET") {
      return vazio();
    }
    return HttpResponse.json([]);
  }),
);

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  pedidos = [];
  configurado = true;
  eu = () => HttpResponse.json(EU);
  document.documentElement.lang = "pt-BR";
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  servidor.resetHandlers();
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

function abrir(caminho: string, tema?: string) {
  window.history.pushState({}, "", caminho);
  const consultas = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  render(<App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(tema)} />);
  return consultas;
}

const escrever = (rotulo: string | RegExp, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo, { selector: "input" }), {
    target: { value: valor },
  });

const enviados = (caminho: string, metodo = "POST") =>
  pedidos.filter((p) => p.caminho === caminho && p.metodo === metodo);

describe("Entrar", () => {
  it("campos com autocomplete certo, mostrar senha e nada no armazenamento do navegador", async () => {
    abrir("/entrar");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    const usuario = screen.getByLabelText("Usuário");
    const senha = screen.getByLabelText("Senha", { selector: "input" });
    expect(usuario.getAttribute("autocomplete")).toBe("username");
    expect(senha.getAttribute("autocomplete")).toBe("current-password");
    expect(senha.getAttribute("type")).toBe("password");
    const mostrar = screen.getByRole("button", { name: "Mostrar senha" });
    expect(mostrar.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(mostrar);
    expect(senha.getAttribute("type")).toBe("text");
    expect(mostrar.getAttribute("aria-pressed")).toBe("true");
    // Sem casca (rota publica) e com um unico <main>.
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });

  it("entra e vai para o destino do ?volta=, sem gravar nada no navegador", async () => {
    abrir("/entrar?volta=%2Fconta");
    await screen.findByText(/Sua sessão terminou/);
    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await screen.findByRole("heading", { level: 1, name: "Conta" });
    expect(window.location.pathname).toBe("/conta");
    expect(enviados("/sessao")[0]?.corpo).toEqual({ login: "ana", senha: SENHA });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it.each(["%2F%2Fevil.com", "https%3A%2F%2Fx", "%2F%5Cevil.com"])(
    "volta malicioso (%s) vira /",
    async (volta) => {
      abrir(`/entrar?volta=${volta}`);
      await screen.findByRole("heading", { level: 1, name: "Entrar" });
      escrever("Usuário", "ana");
      escrever("Senha", SENHA);
      fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
      await screen.findByRole("navigation", { name: "Principal" });
      expect(window.location.pathname).toBe("/");
      expect(window.location.host).toBe("localhost:3000");
    },
  );

  it("usuario ou senha errados: mensagem unica, senha apagada, nada ecoado", async () => {
    servidor.use(http.post("*/api/v1/sessao", () => problema(401, "credenciais_invalidas")));
    abrir("/entrar");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    const alerta = await screen.findByText("Usuário ou senha incorretos.");
    expect(alerta.closest('[role="alert"]')).not.toBeNull();
    expect(document.body.textContent).not.toContain(SENHA);
    expect((screen.getByLabelText("Senha", { selector: "input" }) as HTMLInputElement).value).toBe(
      "",
    );
    // Continua em Entrar (a falha do login nao e "sessao perdida").
    expect(window.location.pathname).toBe("/entrar");
  });

  it("429: contagem regressiva do Retry-After e botao bloqueado", async () => {
    let tentativas = 0;
    servidor.use(
      http.post("*/api/v1/sessao", () => {
        tentativas += 1;
        return problema(429, "muitas_tentativas", { "Retry-After": "75" });
      }),
    );
    abrir("/entrar");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("Tente de novo em 1 min 15 s.")).toBeTruthy();
    const botao = screen.getByRole("button", { name: "Entrar" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    fireEvent.submit(botao.closest("form") as HTMLFormElement);
    expect(tentativas).toBe(1);
  });

  it("campos vazios: erro ligado ao campo e sem pedido", async () => {
    abrir("/entrar");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    const usuario = screen.getByLabelText("Usuário");
    await waitFor(() => expect(usuario.getAttribute("aria-invalid")).toBe("true"));
    const ids = usuario.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(ids)?.textContent).toContain("Preencha este campo.");
    expect(document.activeElement).toBe(usuario);
    expect(enviados("/sessao")).toHaveLength(0);
  });

  it("erro em /acesso/estado: mensagem amigavel e tentar de novo", async () => {
    let falhar = true;
    servidor.use(
      http.get("*/api/v1/acesso/estado", () =>
        falhar ? problema(500, "erro_interno") : HttpResponse.json({ configurado: true }),
      ),
    );
    abrir("/entrar");
    const botao = await screen.findByRole("button", { name: "Tentar de novo" });
    expect(screen.getByText("Erro interno no assistente. Tente de novo.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("detalhe");
    falhar = false;
    fireEvent.click(botao);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull(),
    );
  });

  it("sem rede: aviso de offline na tela publica", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    try {
      abrir("/entrar");
      await screen.findByRole("heading", { level: 1, name: "Entrar" });
      expect(screen.getByText("Sem conexão.")).toBeTruthy();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
    }
  });

  it("instalacao sem admin leva ao primeiro acesso", async () => {
    configurado = false;
    abrir("/entrar");
    await screen.findByRole("heading", { level: 1, name: "Primeiro acesso" });
    expect(window.location.pathname).toBe("/primeiro-acesso");
  });
});

describe("Primeiro acesso", () => {
  it("valida como o backend e cria a conta, ja entrando", async () => {
    configurado = false;
    abrir("/primeiro-acesso");
    await screen.findByRole("heading", { level: 1, name: "Primeiro acesso" });
    expect(screen.getByLabelText("Senha", { selector: "input" }).getAttribute("autocomplete")).toBe(
      "new-password",
    );
    escrever("Seu nome", "Ana");
    escrever("Usuário", "ana silva");
    escrever("Senha", "curta");
    escrever("Confirme a senha", "curta");
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    expect(
      await screen.findByText(/letras sem acento/, { selector: "p[id$='-erro']" }),
    ).toBeTruthy();
    expect(screen.getByText("A senha precisa de pelo menos 10 caracteres.")).toBeTruthy();
    expect(enviados("/acesso/primeiro-admin")).toHaveLength(0);

    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    escrever("Confirme a senha", `${SENHA}x`);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    expect(await screen.findByText("As duas senhas não são iguais. Digite de novo.")).toBeTruthy();

    escrever("Confirme a senha", SENHA);
    configurado = true;
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    await screen.findByRole("navigation", { name: "Principal" });
    expect(window.location.pathname).toBe("/");
    expect(enviados("/acesso/primeiro-admin")[0]?.corpo).toEqual({
      nome: "Ana",
      login: "ana",
      senha: SENHA,
    });
  });

  it("recusa do servidor por nao ser local mostra o aviso", async () => {
    configurado = false;
    servidor.use(
      http.post("*/api/v1/acesso/primeiro-admin", () => problema(403, "primeiro_acesso_so_local")),
    );
    abrir("/primeiro-acesso");
    await screen.findByRole("heading", { level: 1, name: "Primeiro acesso" });
    escrever("Seu nome", "Ana");
    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    escrever("Confirme a senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    await screen.findByRole("heading", { level: 1, name: "Configure pelo próprio computador" });
  });

  it("fora de 127.0.0.1 so orienta (sem formulario)", async () => {
    configurado = false;
    const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const roteador = createMemoryRouter(
      [{ path: "/", element: <PrimeiroAcesso host="maquina.tail1234.ts.net" /> }],
      { initialEntries: ["/"] },
    );
    render(
      <ContextoCliente.Provider value={criarCliente()}>
        <QueryClientProvider client={consultas}>
          <ProvedorAvisos>
            <RouterProvider router={roteador} />
          </ProvedorAvisos>
        </QueryClientProvider>
      </ContextoCliente.Provider>,
    );
    await screen.findByRole("heading", { level: 1, name: "Configure pelo próprio computador" });
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByLabelText("Senha")).toBeNull();
  });

  it("ja configurado leva a Entrar", async () => {
    abrir("/primeiro-acesso");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
  });
});

describe("Convite e redefinicao", () => {
  it("le o codigo do fragmento, apaga da barra e envia normalizado", async () => {
    abrir("/convite#abcd-efgh-jkmn");
    await screen.findByRole("heading", { level: 1, name: "Aceitar convite" });
    await waitFor(() => expect(window.location.hash).toBe(""));
    expect(window.location.pathname).toBe("/convite");
    expect((screen.getByLabelText("Código do convite") as HTMLInputElement).value).toBe(
      "ABCD-EFGH-JKMN",
    );
    escrever("Seu nome", "Bia");
    escrever("Usuário", "bia");
    escrever("Senha", SENHA);
    escrever("Confirme a senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    await screen.findByRole("navigation", { name: "Principal" });
    expect(enviados("/convites/aceitar")[0]?.corpo).toEqual({
      codigo: "ABCDEFGHJKMN",
      login: "bia",
      nome: "Bia",
      senha: SENHA,
    });
  });

  it("sem codigo no link: aviso e campo para digitar; codigo recusado vai para o campo", async () => {
    servidor.use(http.post("*/api/v1/convites/aceitar", () => problema(400, "codigo_invalido")));
    abrir("/convite");
    await screen.findByText(/O link não trouxe um código válido/);
    escrever("Código do convite", "WXYZ-2345-6789");
    escrever("Seu nome", "Bia");
    escrever("Usuário", "bia");
    escrever("Senha", SENHA);
    escrever("Confirme a senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    const campo = screen.getByLabelText("Código do convite");
    await waitFor(() => expect(campo.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByText(/Código inválido ou expirado/)).toBeTruthy();
    expect(window.location.pathname).toBe("/convite");
  });

  it("login em uso aparece no campo Usuario", async () => {
    servidor.use(http.post("*/api/v1/convites/aceitar", () => problema(409, "login_em_uso")));
    abrir("/convite#WXYZ-2345-6789");
    await screen.findByRole("heading", { level: 1, name: "Aceitar convite" });
    escrever("Seu nome", "Bia");
    escrever("Usuário", "ana");
    escrever("Senha", SENHA);
    escrever("Confirme a senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    expect(await screen.findByText("Esse usuário já existe. Escolha outro.")).toBeTruthy();
  });

  it("redefine a senha e oferece Entrar", async () => {
    abrir("/redefinir#WXYZ-2345-6789");
    await screen.findByRole("heading", { level: 1, name: "Redefinir senha" });
    await waitFor(() => expect(window.location.hash).toBe(""));
    escrever("Nova senha", SENHA);
    escrever("Confirme a nova senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Salvar nova senha" }));
    await screen.findByRole("heading", { level: 1, name: "Senha redefinida" });
    expect(enviados("/redefinicoes/usar")[0]?.corpo).toEqual({
      codigo: "WXYZ23456789",
      nova_senha: SENHA,
    });
    expect(screen.getByRole("link", { name: "Entrar com a senha nova" })).toBeTruthy();
  });
});

describe("guarda de sessao", () => {
  it("401 em qualquer consulta limpa o cache e vai para Entrar com o volta", async () => {
    eu = () => problema(401, "nao_autenticado");
    const consultas = abrir("/conta?aba=senha");
    consultas.setQueryData(["meses"], [{ mes: "2026-11" }]);
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    expect(window.location.pathname).toBe("/entrar");
    expect(new URLSearchParams(window.location.search).get("volta")).toBe("/conta?aba=senha");
    expect(consultas.getQueryData(["meses"])).toBeUndefined();
    expect(consultas.getQueryData(["eu"])).toBeUndefined();
  });

  it("sem sessao, a casca nunca aparece (nem skeletons)", async () => {
    eu = () => problema(401, "nao_autenticado");
    abrir("/transacoes");
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    expect(screen.queryByRole("navigation", { name: "Principal" })).toBeNull();
    expect(enviados("/meses", "GET")).toHaveLength(0);
  });

  it("instalacao sem admin: rota protegida vai direto ao primeiro acesso", async () => {
    configurado = false;
    eu = () => problema(401, "nao_autenticado");
    abrir("/mercado");
    await screen.findByRole("heading", { level: 1, name: "Primeiro acesso" });
    expect(window.location.pathname).toBe("/primeiro-acesso");
  });

  it("PWA aberto sem rede: a casca aparece com o aviso, sem ficar em Carregando", async () => {
    // Sem rede o `/eu` fica pausado (nem sucesso nem erro): a casca nao pode esperar por ele.
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    onlineManager.setOnline(false);
    try {
      abrir("/importar");
      expect(await screen.findByRole("navigation", { name: "Principal" })).toBeTruthy();
      expect(screen.getByText(/Sem conexão\./)).toBeTruthy();
      expect(enviados("/eu", "GET")).toHaveLength(0);
    } finally {
      // A rede volta: o `/eu` sai, e um 401 ainda leva a Entrar.
      eu = () => problema(401, "nao_autenticado");
      Reflect.deleteProperty(navigator, "onLine");
      onlineManager.setOnline(true);
    }
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
  });

  it("sessao expirada numa tela qualquer tambem leva a Entrar", async () => {
    servidor.use(http.get("*/api/v1/meses", () => problema(401, "sessao_expirada")));
    abrir("/transacoes");
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    expect(new URLSearchParams(window.location.search).get("volta")).toBe("/transacoes");
  });

  it("menu da conta: nome do usuario, Conta e Sair (limpa o cache)", async () => {
    const consultas = abrir("/conta");
    const botao = await screen.findByRole("button", { name: "Conta de Ana" });
    fireEvent.click(botao);
    const folha = await screen.findByRole("dialog", { name: "Sua conta" });
    expect(within(folha).getByRole("link", { name: "Conta" }).getAttribute("href")).toBe("/conta");
    fireEvent.click(within(folha).getByRole("button", { name: "Sair" }));
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    expect(window.location.pathname).toBe("/entrar");
    expect(window.location.search).toBe("");
    expect(enviados("/sessao", "DELETE")).toHaveLength(1);
    expect(consultas.getQueryData(["eu"])).toBeUndefined();
  });
});

describe("Conta", () => {
  it("mostra os dados e salva o nome", async () => {
    servidor.use(
      http.patch("*/api/v1/eu", async ({ request }) => {
        const corpo = (await request.json()) as { nome: string };
        return HttpResponse.json({ ...EU, nome: corpo.nome });
      }),
    );
    abrir("/conta");
    const dados = await screen.findByRole("region", { name: "Seus dados" });
    expect(within(dados).getByText("ana")).toBeTruthy();
    expect(within(dados).getByText("Administra o assistente")).toBeTruthy();
    escrever("Nome", "  Ana Maria ");
    fireEvent.click(screen.getByRole("button", { name: "Salvar nome" }));
    expect(await screen.findByText("Nome salvo.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Conta de Ana Maria" })).toBeTruthy();
  });

  it("troca a senha: senha atual errada no campo; sucesso limpa os campos", async () => {
    const corpos: unknown[] = [];
    servidor.use(
      http.post("*/api/v1/eu/senha", async ({ request }) => {
        corpos.push(await request.json());
        return corpos.length === 1 ? problema(400, "senha_atual_incorreta") : vazio();
      }),
    );
    abrir("/conta");
    await screen.findByRole("region", { name: "Trocar senha" });
    const atual = screen.getByLabelText("Senha atual", { selector: "input" });
    expect(atual.getAttribute("autocomplete")).toBe("current-password");
    expect(
      screen.getByLabelText("Nova senha", { selector: "input" }).getAttribute("autocomplete"),
    ).toBe("new-password");
    escrever("Nova senha", "ana");
    escrever("Senha atual", "errada-123");
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha" }));
    expect(await screen.findByText("A senha precisa de pelo menos 10 caracteres.")).toBeTruthy();

    escrever("Nova senha", SENHA);
    escrever("Confirme a nova senha", SENHA);
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha" }));
    expect(await screen.findByText("A senha atual não confere.")).toBeTruthy();
    expect(atual.getAttribute("aria-invalid")).toBe("true");

    escrever("Senha atual", "certa-1234567");
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha" }));
    expect(await screen.findByText(/Senha trocada/)).toBeTruthy();
    expect((atual as HTMLInputElement).value).toBe("");
    expect(corpos[1]).toEqual({
      senha_atual: "certa-1234567",
      nova_senha: SENHA,
    });
  });

  it("sair de todos os aparelhos pede confirmacao e volta a Entrar", async () => {
    abrir("/conta");
    fireEvent.click(await screen.findByRole("button", { name: "Sair de todos os aparelhos" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Sair de todos os aparelhos?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Sair de todos" }));
    await screen.findByRole("heading", { level: 1, name: "Entrar" });
    expect(enviados("/eu/sair-de-todos")).toHaveLength(1);
  });
});

describe("acessibilidade (axe nos 3 temas)", () => {
  const TELAS: ReadonlyArray<readonly [string, string, () => void]> = [
    ["/entrar", "Entrar", () => undefined],
    [
      "/primeiro-acesso",
      "Primeiro acesso",
      () => {
        configurado = false;
      },
    ],
    ["/convite#ABCD-EFGH-JKMN", "Aceitar convite", () => undefined],
    ["/redefinir", "Redefinir senha", () => undefined],
    ["/conta", "Conta", () => undefined],
  ];
  const casos = TELAS.flatMap(([caminho, titulo, preparar]) =>
    ["claro", "escuro", "bege"].map((tema) => [titulo, tema, caminho, preparar] as const),
  );

  it.each(casos)("%s sem violacoes (tema %s)", async (titulo, tema, caminho, preparar) => {
    preparar();
    abrir(caminho, tema);
    await screen.findByRole("heading", { level: 1, name: titulo });
    if (titulo === "Conta") {
      await screen.findByRole("region", { name: "Seus dados" });
    }
    expect(document.documentElement.dataset.tema).toBe(tema);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("erros de campo continuam sem violacoes e ligados por aria-describedby", async () => {
    abrir("/convite");
    await screen.findByRole("heading", { level: 1, name: "Aceitar convite" });
    fireEvent.click(screen.getByRole("button", { name: "Criar conta e entrar" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Código do convite").getAttribute("aria-invalid")).toBe("true"),
    );
    for (const campo of document.querySelectorAll('[aria-invalid="true"]')) {
      const ids = (campo.getAttribute("aria-describedby") ?? "").split(" ");
      expect(ids.some((id) => document.getElementById(id)?.textContent !== "")).toBe(true);
    }
    expect(await violacoesAxe()).toEqual([]);
  });
});
