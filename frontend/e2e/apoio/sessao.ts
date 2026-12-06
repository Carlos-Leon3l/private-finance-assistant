/**
 * Contas FICTICIAS do E2E (Fase 3a): primeiro admin, membros por convite e login pela API.
 *
 * - O primeiro admin so pode ser criado pelo proprio PC (Host de loopback): o servidor do E2E
 *   escuta em 127.0.0.1, entao o `request` do Playwright cumpre a regra.
 * - `page.request` divide os cookies com o navegador da pagina: entrar por ele ja deixa a
 *   pagina com a sessao (cookie HttpOnly, SameSite=Strict).
 * - Escrita com sessao exige `Origin` (RNF-01). O navegador manda sozinho; os contextos de API
 *   criados aqui (`novaApi`) mandam o `Origin` da propria origem do E2E.
 */
import type { APIRequestContext, APIResponse, PlaywrightWorkerArgs } from "@playwright/test";

type Playwright = PlaywrightWorkerArgs["playwright"];

export interface ContaFicticia {
  readonly login: string;
  readonly nome: string;
  readonly senha: string;
}

/** Quem administra nos testes (criado pelo primeiro acesso). */
export const ADMIN_E2E: ContaFicticia = {
  login: "admin.ficticio",
  nome: "Admin Fictício",
  senha: "senha-ficticia-do-admin",
};

async function exigirOk(resposta: APIResponse, oQue: string): Promise<APIResponse> {
  if (!resposta.ok()) {
    throw new Error(`${oQue}: API respondeu ${resposta.status()}`);
  }
  return resposta;
}

/** Contexto de API com o `Origin` da origem do E2E (como um navegador na mesma origem). */
export function novaApi(playwright: Playwright, origem: string): Promise<APIRequestContext> {
  return playwright.request.newContext({
    baseURL: origem,
    extraHTTPHeaders: { Origin: origem },
  });
}

export async function instalacaoConfigurada(api: APIRequestContext): Promise<boolean> {
  const resposta = await exigirOk(await api.get("/api/v1/acesso/estado"), "Estado do acesso");
  return ((await resposta.json()) as { configurado: boolean }).configurado;
}

export async function entrar(api: APIRequestContext, conta: ContaFicticia): Promise<void> {
  await exigirOk(
    await api.post("/api/v1/sessao", { data: { login: conta.login, senha: conta.senha } }),
    `Login de ${conta.login}`,
  );
}

/**
 * Garante o admin ficticio e deixa `api` (ou `page.request`) com a sessao dele: na primeira
 * vez cria o primeiro admin (so pelo loopback); depois, so entra. Idempotente.
 */
export async function entrarComoAdmin(api: APIRequestContext): Promise<void> {
  if (await instalacaoConfigurada(api)) {
    await entrar(api, ADMIN_E2E);
    return;
  }
  await exigirOk(
    await api.post("/api/v1/acesso/primeiro-admin", {
      data: { login: ADMIN_E2E.login, nome: ADMIN_E2E.nome, senha: ADMIN_E2E.senha },
    }),
    "Primeiro admin",
  );
}

/** Gera um convite com a sessao de admin de `apiAdmin`. Devolve o codigo e o link. */
export async function gerarConvite(
  apiAdmin: APIRequestContext,
): Promise<{ readonly codigo: string; readonly link: string }> {
  const resposta = await exigirOk(await apiAdmin.post("/api/v1/convites"), "Convite");
  return (await resposta.json()) as { codigo: string; link: string };
}

/**
 * Cria um membro por convite (gerado pelo admin) e deixa `api` com a sessao dele. Se o
 * login ja existir (rodada repetida no mesmo banco), so entra.
 */
export async function garantirMembro(
  apiAdmin: APIRequestContext,
  api: APIRequestContext,
  conta: ContaFicticia,
): Promise<void> {
  const login = await api.post("/api/v1/sessao", {
    data: { login: conta.login, senha: conta.senha },
  });
  if (login.ok()) {
    return;
  }
  const { codigo } = await gerarConvite(apiAdmin);
  await exigirOk(
    await api.post("/api/v1/convites/aceitar", {
      data: { codigo, login: conta.login, nome: conta.nome, senha: conta.senha },
    }),
    `Aceitar convite de ${conta.login}`,
  );
}
