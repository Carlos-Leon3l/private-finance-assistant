/**
 * Gera as capturas de tela do README com os extratos FICTICIOS de `backend/exemplos`
 * (banco temporario, categorias aplicadas pela API, metas de exemplo). Reproduzivel:
 *   npm run build && npx playwright test -c playwright.capturas.config.ts
 */
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { semearDadosFicticios } from "../e2e/apoio/dados-ficticios";
import {
  type ContaFicticia,
  entrarComoAdmin,
  garantirMembro,
  gerarConvite,
  novaApi,
} from "../e2e/apoio/sessao";

const PASTA_SAIDA = resolve(dirname(fileURLToPath(import.meta.url)), "../../.github/assets");

const DESKTOP = { width: 1440, height: 900 };

const PESSOAS_FICTICIAS: readonly ContaFicticia[] = [
  { login: "bia.exemplo", nome: "Bia Exemplo", senha: "senha-ficticia-bia-1" },
  { login: "caio.exemplo", nome: "Caio Exemplo", senha: "senha-ficticia-caio-1" },
];
const CELULAR = { width: 390, height: 844 };

async function preparar(page: Page, tema: "claro" | "escuro" | "bege") {
  await page.addInitScript((t) => window.localStorage.setItem("assistente.tema", t), tema);
}

async function aguardarPainel(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: "Painel" })).toBeVisible();
  const cartoes = page.getByRole("region", { name: "Totais do período" });
  await expect(cartoes).toHaveAttribute("aria-busy", "false");
  await expect(page.getByRole("figure", { name: "Gastos por categoria" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  // Sem animacoes no quadro final.
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important}",
  });
}

test.beforeAll(async ({ playwright, baseURL }) => {
  mkdirSync(PASTA_SAIDA, { recursive: true });
  const api = await novaApi(playwright, baseURL ?? "");
  await semearDadosFicticios(api);
  // Pessoas ficticias para a captura da tela Pessoas (e um convite pendente).
  for (const conta of PESSOAS_FICTICIAS) {
    const outra = await novaApi(playwright, baseURL ?? "");
    await garantirMembro(api, outra, conta);
    await outra.dispose();
  }
  await gerarConvite(api);
  await api.dispose();
});

test.beforeEach(async ({ page }) => {
  await entrarComoAdmin(page.request);
});

test("painel, desktop, tema claro", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await preparar(page, "claro");
  await page.goto("/?mes=2026-11");
  await aguardarPainel(page);
  await page.screenshot({ path: resolve(PASTA_SAIDA, "painel-desktop-claro.png") });
});

test("painel, desktop, tema escuro, filtro cruzado ativo", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await preparar(page, "escuro");
  await page.goto("/?de=2026-10-01&ate=2026-11-26&categoria=1&foco=2026-10");
  await aguardarPainel(page);
  await expect(page.getByRole("group", { name: "Filtros ativos" })).toBeVisible();
  await page.screenshot({ path: resolve(PASTA_SAIDA, "painel-desktop-escuro-filtro.png") });
});

test("painel, celular 390 px, tema bege", async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await preparar(page, "bege");
  await page.goto("/?mes=2026-11");
  await aguardarPainel(page);
  await page.screenshot({ path: resolve(PASTA_SAIDA, "painel-celular-bege.png") });
});

test("mercado, desktop, tema claro, ativo destacado", async ({ page }) => {
  // Cotacoes, indicadores e manchetes 100% ficticios (rede simulada do servidor de teste).
  await page.setViewportSize({ width: DESKTOP.width, height: 1100 });
  await preparar(page, "claro");
  await page.goto("/mercado?ativo=%5EBVSP");
  await expect(page.getByRole("heading", { level: 1, name: "Mercado" })).toBeVisible();
  await expect(page.getByRole("figure", { name: /Ativos e CDI em base 100/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Filtros ativos" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important}",
  });
  await page.screenshot({ path: resolve(PASTA_SAIDA, "mercado-desktop-claro.png") });
});

test("categorias com meta", async ({ page }) => {
  // Mais alta que o painel: as categorias com meta (Lazer, Mercado) ficam no quadro.
  await page.setViewportSize({ width: DESKTOP.width, height: 1250 });
  await preparar(page, "claro");
  await page.goto("/categorias");
  await expect(page.getByRole("heading", { level: 1, name: "Categorias" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: resolve(PASTA_SAIDA, "categorias-metas.png") });
});

test("entrar, celular 390 px, tema escuro", async ({ page }) => {
  // Tela publica: sem a sessao aberta no beforeEach.
  await page.context().clearCookies();
  await page.setViewportSize(CELULAR);
  await preparar(page, "escuro");
  await page.goto("/entrar");
  await expect(page.getByRole("heading", { level: 1, name: "Entrar" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important}",
  });
  await page.screenshot({ path: resolve(PASTA_SAIDA, "entrar-celular-escuro.png") });
});

test("pessoas, desktop, tema claro", async ({ page }) => {
  await page.setViewportSize({ width: DESKTOP.width, height: 1180 });
  await preparar(page, "claro");
  await page.goto("/pessoas");
  await expect(page.getByRole("heading", { level: 1, name: "Pessoas" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pessoas da casa" })).toContainText("Caio Exemplo");
  await expect(page.getByRole("region", { name: "Convites pendentes" })).toContainText("Vale até");
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important}",
  });
  await page.screenshot({ path: resolve(PASTA_SAIDA, "pessoas-desktop-claro.png") });
});
