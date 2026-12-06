import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { ORIGEM_E2E } from "../playwright.config";
import { type ContaFicticia, entrarComoAdmin, garantirMembro, novaApi } from "./apoio/sessao";

const EXTRATO_OFX_EXEMPLO = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../backend/exemplos/extrato_exemplo.ofx",
);

const CHAVES_PERMITIDAS = new Set(["assistente.tema", "assistente.menu", "assistente.boas-vindas"]);

/**
 * Conta propria deste fluxo (membro convidado pelo admin ficticio): comeca vazia, sem
 * depender da ordem dos outros arquivos de E2E, que usam a conta do admin.
 */
const MEMBRO_FLUXO: ContaFicticia = {
  login: "fluxo.ficticio",
  nome: "Pessoa do Fluxo",
  senha: "senha-ficticia-do-fluxo",
};

test.beforeEach(async ({ playwright, page }) => {
  const admin = await novaApi(playwright, ORIGEM_E2E);
  await entrarComoAdmin(admin);
  await garantirMembro(admin, page.request, MEMBRO_FLUXO);
  await admin.dispose();
});

test("fluxo principal ponta a ponta, privacidade, PWA sem /api no cache e abertura offline", async ({
  context,
  page,
}) => {
  const requisicoesExternas: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("http://") || url.startsWith("https://")) {
      const u = new URL(url);
      if (u.origin !== "http://127.0.0.1:8018") {
        requisicoesExternas.push(url);
      }
    }
  });

  // 1. Estado vazio inicial + CSP estrita + manifesto e SW servidos
  const respostaInicial = await page.goto("/");
  expect(respostaInicial?.status()).toBe(200);
  const csp = respostaInicial?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");

  await expect(page.getByRole("heading", { name: "Importe seu primeiro extrato" })).toBeVisible();

  const respManifesto = await page.request.get("/manifest.webmanifest");
  expect(respManifesto.status()).toBe(200);
  const respSw = await page.request.get("/sw.js");
  expect(respSw.status()).toBe(200);

  // 2. Navegar para /importar e enviar o extrato OFX ficticio
  await page.getByRole("link", { name: "Importar primeiro extrato" }).click();
  await expect(page).toHaveURL(/\/importar$/);
  await expect(page.getByRole("heading", { level: 1, name: "Importar" })).toBeVisible();

  await page.getByTestId("entrada-arquivo").setInputFiles(EXTRATO_OFX_EXEMPLO);
  await page.getByRole("button", { name: "Importar extrato" }).click();

  await expect(page.getByText("Importado", { exact: true })).toBeVisible();
  await expect(page.getByText("56 transações lidas no arquivo.")).toBeVisible();

  // 3. Conferir o Painel populado e ir para Transacoes corrigir uma categoria criando regra
  await page.getByRole("link", { name: "Ver painel" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByLabel("Mês", { exact: true })).toHaveValue("2026-11");
  // Painel interativo: 4 cartoes vindos do /analise e o botao de calendario.
  const totaisPeriodo = page.getByRole("region", { name: "Totais do período" });
  await expect(totaisPeriodo.getByText("Entradas", { exact: true })).toBeVisible();
  await expect(totaisPeriodo.getByText("Total investido")).toBeVisible();
  await expect(page.getByRole("button", { name: "Escolher período" })).toBeVisible();

  await page.getByRole("link", { name: /^Transações/ }).click();
  await expect(page).toHaveURL(/\/transacoes/);

  await page.getByLabel("Buscar na descrição", { exact: true }).fill("SUPERMERCADO BOM PRECO");
  const linhaMercado = page.getByRole("button", { name: /SUPERMERCADO BOM PRECO/ }).first();
  await expect(linhaMercado).toBeVisible();
  await linhaMercado.click();

  const folha = page.getByRole("dialog", { name: "Corrigir categoria" });
  await expect(folha).toBeVisible();
  await folha.getByRole("radio", { name: /^Mercado\b/ }).click();
  const caixaRegra = folha.getByRole("checkbox", { name: "Criar regra para as próximas" });
  if (!(await caixaRegra.isChecked())) {
    await caixaRegra.check();
  }
  await folha.getByRole("button", { name: "Salvar categoria" }).click();
  await expect(folha).toBeHidden();

  // 4. Preferencia de tema e allowlist estrita de localStorage (RNF-01)
  await page.getByRole("button", { name: "Tema" }).click();
  const folhaTema = page.getByRole("dialog", { name: "Aparência" });
  await folhaTema.getByRole("radio", { name: /Bege/ }).click();
  await page.keyboard.press("Escape");
  await expect(folhaTema).toBeHidden();

  const chavesGravas = await page.evaluate(() => Object.keys(window.localStorage));
  for (const chave of chavesGravas) {
    expect(CHAVES_PERMITIDAS.has(chave)).toBe(true);
  }

  // 5. Service Worker ativo, Cache Storage sem nenhuma rota /api e abertura offline do shell
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  const entradasNoCache = await page.evaluate(async () => {
    const nomes = await caches.keys();
    const urls: string[] = [];
    for (const nome of nomes) {
      const cache = await caches.open(nome);
      const pedidos = await cache.keys();
      for (const p of pedidos) {
        urls.push(new URL(p.url).pathname);
      }
    }
    return urls;
  });
  expect(entradasNoCache.length).toBeGreaterThan(0);
  expect(entradasNoCache).toContain("/index.html");
  expect(entradasNoCache.some((u) => u.toLowerCase().startsWith("/api"))).toBe(false);

  // Recarrega uma vez online para garantir que a pagina ja esta controlada pelo SW
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();

  // Simula modo offline: o shell abre sem tela branca e mostra o banner "Sem conexão."
  await context.setOffline(true);
  await page.goto("/importar");
  await expect(page.getByRole("navigation", { name: "Principal" })).toBeVisible();
  await expect(page.getByText(/Sem conexão\./)).toBeVisible();
  await context.setOffline(false);

  expect(requisicoesExternas).toEqual([]);
});
