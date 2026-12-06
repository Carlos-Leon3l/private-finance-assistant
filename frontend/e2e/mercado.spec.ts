/**
 * Tela Mercado ponta a ponta (FastAPI real + SQLite temporario + rede de mercado FICTICIA):
 * o servidor de teste (`backend/tests/apoio/servidor_e2e.py`) ja fez uma coleta com BCB, Yahoo
 * e RSS inventados (MockTransport, nada sai do PC) e atende o "Atualizar agora".
 * Fluxo: abrir Mercado -> destacar um ativo pela lista e pelo grafico (filtro cruzado na URL)
 * -> adicionar ticker -> Atualizar agora (o ticker novo ganha cotacao) -> remover ticker.
 * Mais: nenhuma requisicao do navegador sai da origem, e axe (contraste real) nos 3 temas.
 * Desde a Fase 3a, com a sessao do admin ficticio; o ticker novo entra em "Minha lista".
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Page, test } from "@playwright/test";
import { ORIGEM_E2E } from "../playwright.config";
import { entrarComoAdmin } from "./apoio/sessao";

const exigir = createRequire(import.meta.url);
const CODIGO_AXE = readFileSync(exigir.resolve("axe-core/axe.min.js"), "utf8");

const TICKER_NOVO = "BBAS3.SA";
const NOME_NOVO = "Banco ficticio ON";

async function violacoesAxe(page: Page): Promise<string[]> {
  await page.evaluate(CODIGO_AXE);
  return page.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: `axe` e injetado como global pelo script acima.
    const resultado = await (globalThis as any).axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      // Mesmo criterio do E2E do Painel: os botoes de ativo/serie tem nome acessivel mais rico
      // que o texto visivel fragmentado (valor, variacoes), sempre contendo o nome do ativo.
      rules: { "label-content-name-mismatch": { enabled: false } },
    });
    return resultado.violations.map(
      (v: { id: string; nodes: { target: string[] }[] }) =>
        `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
    );
  });
}

async function abrirMercado(page: Page, caminho = "/mercado") {
  await page.goto(caminho);
  await expect(page.getByRole("heading", { level: 1, name: "Mercado" })).toBeVisible();
  await expect(page.getByText(/^Última coleta:/)).toBeVisible();
  await expect(page.getByRole("figure", { name: /Ativos e CDI em base 100/ })).toBeVisible();
}

const linhaDoAtivo = (page: Page, codigo: string) => page.locator(`[data-ativo="${codigo}"]`);

test.beforeEach(async ({ page }) => {
  await entrarComoAdmin(page.request);
});

test.describe("tela Mercado", () => {
  test("filtro cruzado, adicionar ticker, Atualizar agora e remover ticker", async ({ page }) => {
    const externas: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (/^https?:/.test(url) && new URL(url).origin !== ORIGEM_E2E) {
        externas.push(url);
      }
    });

    await abrirMercado(page);
    // Indicadores do BCB (ficticios) e manchetes do feed ficticio.
    const indicadores = page.getByRole("region", { name: "Indicadores" });
    for (const nome of ["Selic meta", "CDI", "IPCA", "PTAX"]) {
      await expect(indicadores).toContainText(nome);
    }
    const manchete = page.getByRole("link", { name: /Exemplo fictício: bolsa fecha em alta/ });
    await expect(manchete).toBeVisible();
    await expect(manchete).toHaveAttribute("rel", "noopener noreferrer");
    await expect(page.getByText(/^Resumo de mercado de/)).toBeVisible();

    // 1. Lista -> grafico: destacar o Ibovespa (URL, chip, legenda e linha destacada)
    const figura = page.getByRole("figure", { name: /Ativos e CDI em base 100/ });
    await linhaDoAtivo(page, "^BVSP").click();
    await expect(page).toHaveURL(/[?&]ativo=%5EBVSP/);
    await expect(linhaDoAtivo(page, "^BVSP")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("group", { name: "Filtros ativos" })).toContainText("Ibovespa");
    await expect(figura.getByRole("button", { name: /^Ibovespa/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(figura.locator('[data-serie="^BVSP"]').first()).toHaveAttribute(
      "data-destaque",
      "sim",
    );

    // 2. Grafico -> lista: a legenda do grafico troca o destaque para o S&P 500
    await figura.getByRole("button", { name: /^S&P 500/ }).click();
    await expect(page).toHaveURL(/[?&]ativo=%5EGSPC/);
    await expect(linhaDoAtivo(page, "^GSPC")).toHaveAttribute("aria-pressed", "true");
    await expect(linhaDoAtivo(page, "^BVSP")).toHaveAttribute("aria-pressed", "false");

    // Trocar o periodo mantem o destaque; clicar de novo no ativo tira o destaque
    await page.getByRole("button", { name: "5 anos" }).click();
    await expect(page).toHaveURL(/periodo=5a/);
    await expect(page).toHaveURL(/ativo=%5EGSPC/);
    await linhaDoAtivo(page, "^GSPC").click();
    await expect(page).not.toHaveURL(/ativo=/);
    await expect(page.getByRole("group", { name: "Filtros ativos" })).toHaveCount(0);

    // 3. Adicionar ticker pela folha "Editar lista"
    await page.getByRole("button", { name: "Editar lista" }).click();
    const folha = page.getByRole("dialog", { name: "Editar lista" });
    // O admin tem dois formularios (casa e pessoal): usa o da "Minha lista".
    const minha = folha.getByRole("region", { name: "Minha lista" });
    await minha.getByRole("textbox", { name: "Código (ticker)" }).fill(TICKER_NOVO.toLowerCase());
    await minha.getByRole("textbox", { name: "Nome", exact: true }).fill(NOME_NOVO);
    await folha.getByRole("button", { name: "Adicionar à minha lista" }).click();
    await expect(folha.getByRole("button", { name: `Remover ${TICKER_NOVO}` })).toBeVisible();
    await folha.getByRole("button", { name: "Fechar" }).click();
    await expect(folha).toBeHidden();
    await expect(linhaDoAtivo(page, TICKER_NOVO)).toContainText("Sem dados ainda");

    // 4. Atualizar agora: a coleta (rede ficticia) traz a cotacao do ticker novo
    await page.getByRole("button", { name: "Atualizar agora" }).click();
    await expect(page.getByText("Mercado atualizado.")).toBeVisible({ timeout: 15_000 });
    await expect(linhaDoAtivo(page, TICKER_NOVO)).not.toContainText("Sem dados ainda");
    await expect(linhaDoAtivo(page, TICKER_NOVO)).toContainText(/\d/);
    await expect(page.getByText(/parece parado/)).toHaveCount(0);

    // 5. Remover o ticker
    await page.getByRole("button", { name: "Editar lista" }).click();
    await folha.getByRole("button", { name: `Remover ${TICKER_NOVO}` }).click();
    await expect(folha.getByRole("button", { name: `Remover ${TICKER_NOVO}` })).toHaveCount(0);
    await folha.getByRole("button", { name: "Fechar" }).click();
    await expect(linhaDoAtivo(page, TICKER_NOVO)).toHaveCount(0);

    // O navegador so fala com a propria origem (cotacoes e manchetes vem do backend).
    expect(externas).toEqual([]);
  });
});

// O axe e injetado como script avulso; so esta verificacao relaxa a CSP (bypassCSP).
test.describe("acessibilidade da tela Mercado (axe)", () => {
  test.use({ bypassCSP: true });

  for (const tema of ["claro", "escuro", "bege"] as const) {
    test(`axe com contraste real, tema ${tema}`, async ({ page }) => {
      await page.addInitScript((t) => window.localStorage.setItem("assistente.tema", t), tema);
      for (const caminho of ["/mercado", "/mercado?periodo=6m&ativo=%5EBVSP"]) {
        await abrirMercado(page, caminho);
        await page.waitForLoadState("networkidle");
        expect(await violacoesAxe(page), `${caminho} (${tema})`).toEqual([]);
      }
      await page.getByRole("button", { name: "Editar lista" }).click();
      await expect(page.getByRole("dialog", { name: "Editar lista" })).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await violacoesAxe(page), `folha Editar lista (${tema})`).toEqual([]);
    });
  }
});
