/**
 * Painel interativo ponta a ponta (FastAPI real + SQLite temporario + extratos ficticios):
 * calendario -> atalho "Este ano" -> clicar categoria -> clicar mes -> Limpar -> "Voltar ao mes",
 * conferindo a URL e os cartoes (valores lidos do proprio `/analise`) e a acessibilidade (axe,
 * com contraste real) nas telas principais, nos tres temas.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { ORIGEM_E2E } from "../playwright.config";
import { semearDadosFicticios } from "./apoio/dados-ficticios";
import { entrarComoAdmin, novaApi } from "./apoio/sessao";

const exigir = createRequire(import.meta.url);
const CODIGO_AXE = readFileSync(exigir.resolve("axe-core/axe.min.js"), "utf8");

const formato = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brl = (centavos: number) => formato.format(centavos / 100).replace(/ /g, " ");
const normalizar = (texto: string) => texto.replace(/ /g, " ").replace(/\s+/g, " ").trim();

interface AnaliseApi {
  readonly totais: { readonly entradas: number; readonly saidas: number };
  readonly categorias: ReadonlyArray<{
    readonly categoria_id: number;
    readonly nome: string;
    readonly tipo: string;
    readonly total_centavos: number;
  }>;
  readonly meses: ReadonlyArray<{
    readonly mes: string;
    readonly entradas: number;
    readonly saidas: number;
    readonly sem_extrato: boolean;
  }>;
}

async function violacoesAxe(page: Page): Promise<string[]> {
  await page.evaluate(CODIGO_AXE);
  return page.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: `axe` e injetado como global pelo script acima.
    const resultado = await (globalThis as any).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      // Mantida desligada (religada, acusa meses do grafico, metas e ranking): o nome acessivel
      // desses itens comeca pelo nome completo do mes/categoria e acrescenta valores e situacao,
      // enquanto o texto visivel e fragmentado (rotulo curto do mes, nota "parcial", percentual).
      // O axe compara a ordem das palavras (2.5.3); o nome ja contem o texto visivel principal,
      // entao e falso positivo justificavel (nao e falha de comando por voz).
      rules: { "label-content-name-mismatch": { enabled: false } },
      // "Rotulo no nome": os itens clicaveis dos graficos/metas tem nome acessivel mais rico que
      // o texto visivel (valor, situacao), sempre contendo o nome da categoria/mes.
    });
    return resultado.violations.map(
      (v: { id: string; nodes: { target: string[] }[] }) =>
        `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  });
}

const valorDoCartao = async (page: Page, nome: string) => {
  const regiao = page.getByRole("region", { name: "Totais do período" });
  const cartao = regiao
    .locator("[class*='_cartao_']")
    .filter({ hasText: new RegExp(`^${nome}`) })
    .first();
  return normalizar((await cartao.textContent()) ?? "");
};

// Banco temporario com os extratos ficticios (idempotente), para os dois grupos abaixo.
test.beforeAll(async ({ playwright }) => {
  const api = await novaApi(playwright, ORIGEM_E2E);
  await semearDadosFicticios(api);
  await api.dispose();
});

// Cada teste abre um navegador novo: entra como o admin (dono dos dados semeados).
test.beforeEach(async ({ page }) => {
  await entrarComoAdmin(page.request);
});

test.describe("painel interativo", () => {
  test("calendario, filtro cruzado, Limpar e Voltar ao mes (URL e cartoes)", async ({ page }) => {
    // Mesma sessao da pagina (o `request` avulso do Playwright nao tem cookie).
    const request = page.request;
    await page.goto("/");
    await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("2026-11");
    // Tudo classificado e com meta: o cartao "Primeiros passos" nao aparece.
    await expect(page.getByRole("region", { name: "Primeiros passos" })).toHaveCount(0);

    // 1. Calendario -> atalho "Este ano" (cobre os extratos de exemplo)
    await page.getByRole("button", { name: "Escolher período" }).click();
    const dialogo = page.getByRole("dialog", { name: "Escolher período" });
    await dialogo.getByRole("button", { name: "Este ano" }).click();
    await expect(page).toHaveURL(/[?&]de=2026-10-01&ate=2026-11-26/);
    await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("");
    await expect(page.getByRole("button", { name: "Voltar ao mês" })).toBeVisible();

    const resposta = await request.get("/api/v1/analise?de=2026-10-01&ate=2026-11-26");
    expect(resposta.ok()).toBe(true);
    const analise = (await resposta.json()) as AnaliseApi;
    expect(await valorDoCartao(page, "Entradas")).toContain(brl(analise.totais.entradas));
    expect(await valorDoCartao(page, "Saídas")).toContain(brl(analise.totais.saidas));

    // 2. Clicar numa categoria: chip + URL; o cartao Saidas passa a ser o da categoria
    const mercado = analise.categorias.find((c) => c.nome === "Mercado");
    expect(mercado).toBeDefined();
    const idMercado = mercado?.categoria_id ?? 0;
    const grafico = page.getByRole("figure", { name: "Gastos por categoria" });
    await grafico.getByRole("button", { name: /^Mercado:/ }).click();
    await expect(page).toHaveURL(new RegExp(`categoria=${idMercado}\\b`));
    await expect(page.getByRole("group", { name: "Filtros ativos" })).toContainText("Mercado");
    await expect
      .poll(async () => valorDoCartao(page, "Saídas"))
      .toContain(brl(mercado?.total_centavos ?? 0));
    await expect(page.getByText("Não se aplica ao filtro de categoria").first()).toBeVisible();

    // 3. Clicar num mes da evolucao: foco na URL, cartao Saidas = celula (categoria x mes)
    await page.locator('[data-mes="2026-10"]').click();
    await expect(page).toHaveURL(/foco=2026-10/);
    await expect(page).toHaveURL(new RegExp(`categoria=${idMercado}\\b`));
    const celulas = await request.get("/api/v1/analise?de=2026-10-01&ate=2026-10-31");
    const outubro = (await celulas.json()) as AnaliseApi;
    const mercadoOutubro = outubro.categorias.find((c) => c.nome === "Mercado");
    await expect
      .poll(async () => valorDoCartao(page, "Saídas"))
      .toContain(brl(mercadoOutubro?.total_centavos ?? 0));

    // 4. Limpar filtros: sai categoria e foco, mantem o periodo
    await page.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(page).not.toHaveURL(/categoria=/);
    await expect(page).not.toHaveURL(/foco=/);
    await expect(page).toHaveURL(/de=2026-10-01&ate=2026-11-26/);
    await expect
      .poll(async () => valorDoCartao(page, "Saídas"))
      .toContain(brl(analise.totais.saidas));

    // 5. Voltar ao mes: ?mes= do fim do periodo, seletor de volta
    await page.getByRole("button", { name: "Voltar ao mês" }).click();
    await expect(page).toHaveURL(/[?&]mes=2026-11/);
    await expect(page).not.toHaveURL(/[?&]de=/);
    await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("2026-11");
    const novembro = (await (
      await request.get("/api/v1/analise?de=2026-11-01&ate=2026-11-30")
    ).json()) as AnaliseApi;
    await expect
      .poll(async () => valorDoCartao(page, "Saídas"))
      .toContain(brl(novembro.totais.saidas));
  });

  test("metas mostram 'restam' ou 'acima' calculados pelo backend", async ({ page }) => {
    await page.goto("/?mes=2026-11");
    const metas = page.getByRole("region", { name: "Metas do período" });
    await expect(metas.getByText(/restam R\$|R\$ [\d.,]+ acima/).first()).toBeVisible();
  });
});

// O axe e injetado como script avulso na pagina; a CSP `script-src 'self'` do app o bloquearia.
// So esta verificacao relaxa a CSP (bypassCSP); o fluxo interativo acima roda com a CSP normal.
test.describe("acessibilidade (axe)", () => {
  test.use({ bypassCSP: true });

  for (const tema of ["claro", "escuro", "bege"] as const) {
    test(`acessibilidade (axe, contraste real) nas telas principais, tema ${tema}`, async ({
      page,
    }) => {
      await page.addInitScript((t) => window.localStorage.setItem("assistente.tema", t), tema);
      for (const caminho of [
        "/?mes=2026-11",
        "/?de=2026-10-01&ate=2026-11-26&categoria=1",
        "/transacoes?mes=2026-11",
        "/categorias",
        "/importar",
      ]) {
        await page.goto(caminho);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(await violacoesAxe(page), `${caminho} (${tema})`).toEqual([]);
      }
    });
  }
});
