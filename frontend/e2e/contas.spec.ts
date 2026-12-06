/**
 * Contas da familia ponta a ponta (Fase 3a, RF-13): FastAPI real + SQLite temporario.
 * Todas as contas, senhas e extratos sao FICTICIOS.
 *
 * Jornadas, em serie sobre o mesmo banco (cada uma depende da anterior):
 *  1. primeiro acesso pela tela, importacao e sair; rota protegida volta a Entrar;
 *  2. o admin convida pela tela Pessoas e B aceita num navegador novo (outro contexto);
 *  3. isolamento A x B: B comeca vazio e nao alcanca nada de A, nem pela API;
 *  4. membro nao ve Pessoas (menu e URL);
 *  5. Mercado: lista da casa (so admin muda) x lista pessoal (so a pessoa ve);
 *  6. o admin gera a redefinicao e B troca a senha (sessoes antigas caem);
 *  7. o admin desativa B: a sessao de B cai e o 401 leva a Entrar;
 *  8. abrir o app a partir de outra origem mantem a sessao (cookie SameSite=Strict).
 * Mais: axe (contraste real) em Entrar, Pessoas e Conta, nos 3 temas.
 *
 * Este arquivo roda primeiro (ordem alfabetica): encontra a instalacao sem admin.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { ORIGEM_E2E } from "../playwright.config";
import {
  ADMIN_E2E,
  type ContaFicticia,
  entrarComoAdmin,
  instalacaoConfigurada,
} from "./apoio/sessao";

const exigir = createRequire(import.meta.url);
const CODIGO_AXE = readFileSync(exigir.resolve("axe-core/axe.min.js"), "utf8");

const EXTRATO_OFX_FICTICIO = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../backend/exemplos/extrato_exemplo.ofx",
);

const MEMBRO_B: ContaFicticia = {
  login: "bia.ficticia",
  nome: "Bia Fictícia",
  senha: "senha-ficticia-da-bia",
};
const NOVA_SENHA_B = "outra-senha-ficticia-da-bia";
const TICKER_PESSOAL = "ITUB4.SA";

async function preencherSenha(page: Page, rotulo: string, valor: string) {
  await page.getByLabel(rotulo, { exact: true }).fill(valor);
}

async function entrarPelaTela(page: Page, conta: ContaFicticia, senha = conta.senha) {
  await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();
  await page.getByLabel("Usuário", { exact: true }).fill(conta.login);
  await preencherSenha(page, "Senha", senha);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
}

async function abrirMenuConta(page: Page, nome: string) {
  await page.getByRole("button", { name: `Conta de ${nome}` }).click();
  return page.getByRole("dialog", { name: "Sua conta" });
}

/** Painel "codigo uma vez" -> valor do link (o codigo vai no fragmento). */
async function linkDoPainel(page: Page, regiao: string): Promise<string> {
  const painel = page.getByRole("region", { name: regiao });
  await expect(painel).toBeVisible();
  const link = await painel.getByRole("textbox", { name: "Link" }).inputValue();
  expect(link.startsWith(`${ORIGEM_E2E}/`)).toBe(true);
  await painel.getByRole("button", { name: "Pronto, já copiei" }).click();
  await expect(painel).toBeHidden();
  return link;
}

async function violacoesAxe(page: Page): Promise<string[]> {
  await page.evaluate(CODIGO_AXE);
  return page.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: `axe` e injetado como global pelo script acima.
    const resultado = await (globalThis as any).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
    });
    return resultado.violations.map(
      (v: { id: string; nodes: { target: string[] }[] }) =>
        `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  });
}

test.describe("contas da familia", () => {
  test.describe.configure({ mode: "serial" });

  // Navegador de B (outro contexto: cookies e cache proprios), criado na jornada 2.
  let contextoB: BrowserContext;
  let paginaB: Page;

  test.afterAll(async () => {
    await contextoB?.close();
  });

  test("primeiro acesso pela tela, importacao, sair e rota protegida volta a Entrar", async ({
    page,
  }) => {
    test.skip(
      await instalacaoConfigurada(page.request),
      "a instalacao ja tem admin (rode este arquivo primeiro, num banco novo)",
    );
    await page.goto("/");
    await expect(page).toHaveURL(/\/primeiro-acesso$/);
    await expect(page.getByRole("heading", { level: 1, name: "Primeiro acesso" })).toBeVisible();
    await page.getByLabel("Seu nome", { exact: true }).fill(ADMIN_E2E.nome);
    await page.getByLabel("Usuário", { exact: true }).fill(ADMIN_E2E.login);
    await preencherSenha(page, "Senha", ADMIN_E2E.senha);
    await preencherSenha(page, "Confirme a senha", ADMIN_E2E.senha);
    await page.getByRole("button", { name: "Criar conta e entrar" }).click();

    // Ja entrou: Painel vazio, nome no menu.
    await expect(page.getByRole("heading", { name: "Importe seu primeiro extrato" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Conta de ${ADMIN_E2E.nome}` })).toBeVisible();

    await page.getByRole("link", { name: "Importar primeiro extrato" }).click();
    await page.getByTestId("entrada-arquivo").setInputFiles(EXTRATO_OFX_FICTICIO);
    await page.getByRole("button", { name: "Importar extrato" }).click();
    await expect(page.getByText("56 transações lidas no arquivo.")).toBeVisible();

    // Sair pelo menu da conta: volta a Entrar e o cookie deixa de valer.
    const menu = await abrirMenuConta(page, ADMIN_E2E.nome);
    await expect(menu.getByRole("link", { name: "Pessoas" })).toBeVisible();
    await menu.getByRole("button", { name: "Sair" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
    expect((await page.request.get("/api/v1/eu")).status()).toBe(401);

    // Rota protegida sem sessao -> Entrar com `volta`; depois do login, volta para ela.
    await page.goto("/transacoes");
    await expect(page).toHaveURL(/\/entrar\?volta=%2Ftransacoes/);
    await expect(page.getByText(/Sua sessão terminou/)).toBeVisible();
    await entrarPelaTela(page, ADMIN_E2E);
    await expect(page).toHaveURL(/\/transacoes/);
    await expect(page.getByRole("heading", { level: 1, name: "Transações" })).toBeVisible();

    // A tela de primeiro acesso nao serve mais para nada: a API recusa (409).
    const deNovo = await page.request.post("/api/v1/acesso/primeiro-admin", {
      headers: { Origin: ORIGEM_E2E },
      data: { login: "outro.admin", nome: "Outro", senha: "senha-ficticia-outra" },
    });
    expect(deNovo.status()).toBe(409);
  });

  test("admin convida pela tela Pessoas e B aceita em outro navegador", async ({
    page,
    browser,
  }) => {
    await entrarComoAdmin(page.request);
    await page.goto("/pessoas");
    await expect(page.getByRole("heading", { level: 1, name: "Pessoas" })).toBeVisible();
    await page.getByRole("button", { name: "Gerar convite" }).click();
    const link = await linkDoPainel(page, "Convite pronto");
    expect(new URL(link).pathname).toBe("/convite");
    await expect(page.getByRole("region", { name: "Convites pendentes" })).toContainText(
      "Vale até",
    );

    contextoB = await browser.newContext({ baseURL: ORIGEM_E2E });
    paginaB = await contextoB.newPage();
    await paginaB.goto(link);
    await expect(paginaB.getByRole("heading", { level: 1, name: "Aceitar convite" })).toBeVisible();
    // O codigo saiu do fragmento para o campo, e a barra de endereco ficou sem ele.
    await expect(paginaB.getByLabel("Código do convite", { exact: true })).not.toHaveValue("");
    expect(new URL(paginaB.url()).hash).toBe("");
    await paginaB.getByLabel("Seu nome", { exact: true }).fill(MEMBRO_B.nome);
    await paginaB.getByLabel("Usuário", { exact: true }).fill(MEMBRO_B.login);
    await preencherSenha(paginaB, "Senha", MEMBRO_B.senha);
    await preencherSenha(paginaB, "Confirme a senha", MEMBRO_B.senha);
    await paginaB.getByRole("button", { name: "Criar conta e entrar" }).click();
    await expect(paginaB.getByRole("button", { name: `Conta de ${MEMBRO_B.nome}` })).toBeVisible();

    // O convite e de uso unico: some da lista de pendentes do admin.
    await page.reload();
    await expect(page.getByRole("region", { name: "Pessoas da casa" })).toContainText(
      MEMBRO_B.nome,
    );
  });

  test("isolamento A x B: B comeca vazio e nao alcanca os registros de A", async ({ page }) => {
    // B: Painel vazio (as 56 transacoes sao de A), com as categorias padrao proprias.
    await paginaB.goto("/");
    await expect(
      paginaB.getByRole("heading", { name: "Importe seu primeiro extrato" }),
    ).toBeVisible();
    const deB = await paginaB.request.get("/api/v1/transacoes?por_pagina=200");
    expect(((await deB.json()) as { total: number }).total).toBe(0);
    expect(await (await paginaB.request.get("/api/v1/meses")).json()).toEqual([]);
    const categoriasDeB = (await (await paginaB.request.get("/api/v1/categorias")).json()) as {
      id: number;
    }[];
    expect(categoriasDeB).toHaveLength(17);

    // A tem os registros; o id de uma transacao de A nao existe para B (404, sem vazar nada).
    await entrarComoAdmin(page.request);
    const deA = (await (await page.request.get("/api/v1/transacoes?por_pagina=1")).json()) as {
      total: number;
      itens: { id: number }[];
    };
    expect(deA.total).toBe(56);
    const idDeA = deA.itens[0]?.id;
    expect(idDeA).toBeDefined();
    const tentativa = await paginaB.request.patch(`/api/v1/transacoes/${idDeA}`, {
      headers: { Origin: ORIGEM_E2E },
      data: { categoria_id: categoriasDeB[0]?.id, criar_regra: false },
    });
    expect(tentativa.status()).toBe(404);
    expect(
      (
        (await (await page.request.get("/api/v1/transacoes?por_pagina=1")).json()) as {
          total: number;
        }
      ).total,
    ).toBe(56);
  });

  test("membro nao ve Pessoas: nem no menu, nem pela URL, nem pela API", async () => {
    const menu = await abrirMenuConta(paginaB, MEMBRO_B.nome);
    await expect(menu.getByRole("link", { name: "Conta" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Pessoas" })).toHaveCount(0);
    await paginaB.keyboard.press("Escape");

    await paginaB.goto("/pessoas");
    await expect(paginaB.getByRole("heading", { name: "Só administradores" })).toBeVisible();
    expect((await paginaB.request.get("/api/v1/usuarios")).status()).toBe(403);
  });

  test("Mercado: lista da casa so o admin muda; a lista pessoal so a pessoa ve", async ({
    page,
  }) => {
    await paginaB.goto("/mercado");
    await expect(paginaB.getByRole("heading", { level: 1, name: "Mercado" })).toBeVisible();
    // B ve os ativos da casa (coletados pelo servidor de teste).
    await expect(paginaB.locator('[data-ativo="^BVSP"]')).toBeVisible();

    await paginaB.getByRole("button", { name: "Editar lista" }).click();
    const folha = paginaB.getByRole("dialog", { name: "Editar lista" });
    const casa = folha.getByRole("region", { name: "Lista da casa" });
    await expect(casa).toContainText("Só quem administra o assistente muda esta lista.");
    await expect(casa.getByRole("button", { name: /^Remover / })).toHaveCount(0);
    await expect(folha.getByRole("button", { name: "Adicionar à lista da casa" })).toHaveCount(0);

    const minha = folha.getByRole("region", { name: "Minha lista" });
    await minha.getByRole("textbox", { name: "Código (ticker)" }).fill(TICKER_PESSOAL);
    await minha.getByRole("textbox", { name: "Nome", exact: true }).fill("Banco ficticio PN");
    await minha.getByRole("button", { name: "Adicionar à minha lista" }).click();
    await expect(minha.getByRole("button", { name: `Remover ${TICKER_PESSOAL}` })).toBeVisible();
    await folha.getByRole("button", { name: "Fechar" }).click();
    await expect(paginaB.locator(`[data-ativo="${TICKER_PESSOAL}"]`)).toBeVisible();

    // Pela API, membro nao escreve na lista da casa (403).
    const naCasa = await paginaB.request.post("/api/v1/mercado/ativos", {
      headers: { Origin: ORIGEM_E2E },
      data: { codigo: "PETR4.SA", nome: "Petroleo ficticio", tipo: "acao", escopo: "casa" },
    });
    expect(naCasa.status()).toBe(403);

    // O admin nao ve a lista pessoal de B.
    await entrarComoAdmin(page.request);
    await page.goto("/mercado");
    await expect(page.locator('[data-ativo="^BVSP"]')).toBeVisible();
    await expect(page.locator(`[data-ativo="${TICKER_PESSOAL}"]`)).toHaveCount(0);
  });

  test("admin gera a redefinicao e B troca a senha", async ({ page }) => {
    await entrarComoAdmin(page.request);
    await page.goto("/pessoas");
    const lista = page.getByRole("region", { name: "Pessoas da casa" });
    await lista
      .getByRole("button", { name: `Gerar código de redefinição ${MEMBRO_B.nome}` })
      .click();
    const link = await linkDoPainel(page, `Código de redefinição para ${MEMBRO_B.nome}`);
    expect(new URL(link).pathname).toBe("/redefinir");

    await paginaB.goto(link);
    await expect(paginaB.getByRole("heading", { level: 1, name: "Redefinir senha" })).toBeVisible();
    await preencherSenha(paginaB, "Nova senha", NOVA_SENHA_B);
    await preencherSenha(paginaB, "Confirme a nova senha", NOVA_SENHA_B);
    await paginaB.getByRole("button", { name: "Salvar nova senha" }).click();
    await expect(
      paginaB.getByRole("heading", { level: 1, name: "Senha redefinida" }),
    ).toBeVisible();

    // A sessao antiga de B caiu; a senha velha nao entra mais; a nova entra.
    expect((await paginaB.request.get("/api/v1/eu")).status()).toBe(401);
    const velha = await paginaB.request.post("/api/v1/sessao", {
      data: { login: MEMBRO_B.login, senha: MEMBRO_B.senha },
    });
    expect(velha.status()).toBe(401);
    await paginaB.getByRole("link", { name: "Entrar com a senha nova" }).click();
    await entrarPelaTela(paginaB, MEMBRO_B, NOVA_SENHA_B);
    await expect(paginaB.getByRole("button", { name: `Conta de ${MEMBRO_B.nome}` })).toBeVisible();
  });

  test("admin desativa B: a sessao de B cai e o 401 leva a Entrar", async ({ page }) => {
    await paginaB.goto("/transacoes");
    await expect(paginaB.getByRole("heading", { level: 1, name: "Transações" })).toBeVisible();

    await entrarComoAdmin(page.request);
    await page.goto("/pessoas");
    const lista = page.getByRole("region", { name: "Pessoas da casa" });
    await lista.getByRole("button", { name: `Desativar ${MEMBRO_B.nome}` }).click();
    const dialogo = page.getByRole("alertdialog", {
      name: `Desativar o acesso de ${MEMBRO_B.nome}?`,
    });
    await dialogo.getByRole("button", { name: "Desativar acesso" }).click();
    await expect(page.getByText(`Acesso de ${MEMBRO_B.nome} desativado.`)).toBeVisible();

    // B, com a tela aberta, troca de tela: a API responde 401 e o app leva a Entrar.
    await paginaB.getByRole("link", { name: /^Categorias/ }).click();
    await expect(paginaB).toHaveURL(/\/entrar\?volta=%2Fcategorias/);
    await entrarPelaTela(paginaB, MEMBRO_B, NOVA_SENHA_B);
    await expect(paginaB.getByRole("alert")).toBeVisible();
    await expect(paginaB).toHaveURL(/\/entrar/);
  });

  test("abrir o app a partir de outra origem mantem a sessao (SameSite=Strict)", async ({
    page,
  }) => {
    await entrarComoAdmin(page.request);
    // Pagina de origem opaca com um link para o app: a navegacao e entre sites, entao o
    // cookie Strict nao vai no pedido do HTML. O shell abre e a API (mesma origem) o recebe.
    await page.setContent(`<a href="${ORIGEM_E2E}/transacoes">Abrir o assistente</a>`);
    await page.getByRole("link", { name: "Abrir o assistente" }).click();
    await expect(page).toHaveURL(/\/transacoes/);
    await expect(page.getByRole("heading", { level: 1, name: "Transações" })).toBeVisible();
    await expect(page.getByRole("button", { name: `Conta de ${ADMIN_E2E.nome}` })).toBeVisible();
  });
});

// O axe e injetado como script avulso; so esta verificacao relaxa a CSP (bypassCSP).
test.describe("acessibilidade das telas de contas (axe)", () => {
  test.use({ bypassCSP: true });

  for (const tema of ["claro", "escuro", "bege"] as const) {
    test(`axe com contraste real em Entrar, Pessoas e Conta, tema ${tema}`, async ({ page }) => {
      await page.addInitScript((t) => window.localStorage.setItem("assistente.tema", t), tema);
      await page.goto("/entrar");
      await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await violacoesAxe(page), `/entrar (${tema})`).toEqual([]);

      await entrarComoAdmin(page.request);
      for (const [caminho, titulo] of [
        ["/pessoas", "Pessoas"],
        ["/conta", "Conta"],
      ] as const) {
        await page.goto(caminho);
        await expect(page.getByRole("heading", { level: 1, name: titulo })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(await violacoesAxe(page), `${caminho} (${tema})`).toEqual([]);
      }
    });
  }
});
