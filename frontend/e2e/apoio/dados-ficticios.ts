/**
 * Prepara, pela API, um banco temporario com os extratos 100% FICTICIOS de
 * `backend/exemplos`: importa o OFX, classifica cada lancamento (sem IA, por palavra-chave da
 * descricao) e define algumas metas. Idempotente: pode rodar de novo sobre o mesmo banco.
 * Usado pelo E2E do painel e pelo script de capturas do README.
 *
 * Desde a Fase 3a a API exige sessao: antes de semear, cria o primeiro admin ficticio (pelo
 * loopback, como o dono faria no PC) ou entra com ele. Os dados ficam na conta desse admin.
 * Use um contexto criado por `novaApi` (manda o `Origin`, exigido na escrita com sessao).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { APIRequestContext } from "@playwright/test";
import { entrarComoAdmin } from "./sessao";

export const EXTRATO_OFX_FICTICIO = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../../backend/exemplos/extrato_exemplo.ofx",
);

/** Palavra-chave (maiuscula, sem acento) da descricao -> nome da categoria padrao. */
const CATEGORIA_POR_PALAVRA: ReadonlyArray<readonly [string, string]> = [
  ["SUPERMERCADO", "Mercado"],
  ["PADARIA", "Mercado"],
  ["IFOOD", "Restaurantes e Delivery"],
  ["RESTAURANTE", "Restaurantes e Delivery"],
  ["CAFE", "Restaurantes e Delivery"],
  ["UBER", "Transporte"],
  ["POSTO", "Transporte"],
  ["ALUGUEL", "Moradia"],
  ["ENERGIA", "Contas da Casa"],
  ["AGUA", "Contas da Casa"],
  ["INTERNET", "Contas da Casa"],
  ["FARMACIA", "Saúde"],
  ["CURSO", "Educação"],
  ["CINEMA", "Lazer"],
  ["SPOTIFY", "Assinaturas"],
  ["NETFLIX", "Assinaturas"],
  ["LOJA MODA", "Compras"],
  ["TARIFA", "Impostos e Taxas"],
  ["FATURA", "Fatura do Cartão"],
  ["SALARIO", "Salário e Renda"],
  ["PIX RECEBIDO", "Outras Entradas"],
  ["PIX ENVIADO", "Outros"],
  ["TRANSF ENTRE", "Transferências entre Contas"],
  ["APLICACAO", "Investimentos"],
];

/** Metas mensais (centavos) por nome de categoria. */
const METAS_FICTICIAS: ReadonlyArray<readonly [string, number]> = [
  ["Mercado", 50_000],
  ["Restaurantes e Delivery", 15_000],
  ["Lazer", 20_000],
];

interface CategoriaApi {
  readonly id: number;
  readonly nome: string;
}

interface TransacaoApi {
  readonly id: number;
  readonly descricao: string;
  readonly categoria_id: number | null;
}

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

async function json<T>(resposta: { ok(): boolean; status(): number; json(): Promise<T> }) {
  if (!resposta.ok()) {
    throw new Error(`API respondeu ${resposta.status()}`);
  }
  return resposta.json();
}

export async function semearDadosFicticios(
  api: APIRequestContext,
  opcoes: { readonly comMetas?: boolean } = {},
): Promise<void> {
  await entrarComoAdmin(api);
  const meses = await json<unknown[]>(await api.get("/api/v1/meses"));
  if (meses.length === 0) {
    const resposta = await api.post("/api/v1/importacoes", {
      multipart: {
        arquivo: {
          name: "extrato_exemplo.ofx",
          mimeType: "application/x-ofx",
          buffer: readFileSync(EXTRATO_OFX_FICTICIO),
        },
      },
    });
    if (!resposta.ok()) {
      throw new Error(`Importacao falhou: ${resposta.status()}`);
    }
  }

  const categorias = await json<CategoriaApi[]>(await api.get("/api/v1/categorias"));
  const idPorNome = new Map(categorias.map((c) => [c.nome, c.id]));

  const pagina = await json<{ itens: TransacaoApi[] }>(
    await api.get("/api/v1/transacoes?por_pagina=200"),
  );
  for (const t of pagina.itens) {
    if (t.categoria_id !== null) {
      continue;
    }
    const descricao = semAcento(t.descricao);
    const alvo = CATEGORIA_POR_PALAVRA.find(([palavra]) => descricao.includes(palavra));
    const id = alvo === undefined ? undefined : idPorNome.get(alvo[1]);
    if (id !== undefined) {
      const r = await api.patch(`/api/v1/transacoes/${t.id}`, {
        data: { categoria_id: id, criar_regra: false },
      });
      if (!r.ok()) {
        throw new Error(`Correcao falhou: ${r.status()}`);
      }
    }
  }

  if (opcoes.comMetas !== false) {
    for (const [nome, limite] of METAS_FICTICIAS) {
      const id = idPorNome.get(nome);
      if (id !== undefined) {
        const r = await api.put(`/api/v1/orcamentos/${id}`, { data: { limite_centavos: limite } });
        if (!r.ok()) {
          throw new Error(`Meta falhou: ${r.status()}`);
        }
      }
    }
  }
}
