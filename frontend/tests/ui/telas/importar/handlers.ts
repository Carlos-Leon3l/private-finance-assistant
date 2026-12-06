/**
 * Handlers MSW da tela Importar. Tudo FALSO, inventado para os testes: nenhuma conta, banco
 * ou extrato real.
 */
import { HttpResponse, http } from "msw/http";

export const IMPORTACOES_FALSAS = [
  {
    id: 1,
    conta_id: 7,
    formato: "ofx",
    criada_em: "2026-10-03T13:00:00+00:00",
    total: 40,
    novas: 38,
    duplicadas: 2,
    possiveis_duplicatas: 0,
    classificadas_por_regra: 20,
    enfileiradas: 18,
  },
  {
    id: 2,
    conta_id: 8,
    formato: "csv",
    criada_em: "2026-11-05T15:30:00+00:00",
    total: 12,
    novas: 12,
    duplicadas: 0,
    possiveis_duplicatas: 1,
    classificadas_por_regra: 3,
    enfileiradas: 9,
  },
] as const;

export const CONTAS_FALSAS = [
  { id: 7, banco: "Banco Imaginário", apelido: "Corrente fictícia", numero_mascarado: "***01" },
  { id: 8, banco: "Banco de Teste", apelido: null, numero_mascarado: "***99" },
];

export const RESUMO_FALSO = {
  id: 3,
  conta_id: 7,
  formato: "ofx",
  ja_importado: false,
  total: 14,
  novas: 11,
  duplicadas: 3,
  possiveis_duplicatas: 2,
  classificadas_por_regra: 5,
  enfileiradas: 6,
} as const;

export const problema = (status: number, codigo: string, extras: Record<string, unknown> = {}) =>
  HttpResponse.json(
    { type: `urn:assistente:problema:${codigo}`, title: "x", status, detail: "x", ...extras },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );

export interface Contadores {
  importacoes: number;
  tarefas: number;
  saude: number;
  envios: number;
  desfazer: number[];
}

/** Handlers padrao (fila vazia, IA online, 2 importacoes). Cada teste sobrescreve o que quiser. */
export function handlersPadrao(c: Contadores) {
  return [
    http.get("*/api/v1/perfis", () => HttpResponse.json({ nomes: ["banco-ficticio", "outro"] })),
    http.get("*/api/v1/contas", () => HttpResponse.json(CONTAS_FALSAS)),
    http.get("*/api/v1/importacoes", () => {
      c.importacoes += 1;
      return HttpResponse.json(IMPORTACOES_FALSAS);
    }),
    http.get("*/api/v1/tarefas", () => {
      c.tarefas += 1;
      return HttpResponse.json([]);
    }),
    // Usuario da sessao (ficticio): a casca mostra o nome no menu da conta.
    http.get("*/api/v1/eu", () =>
      HttpResponse.json({ id: 1, login: "ana", nome: "Ana", papel: "admin" }),
    ),
    http.get("*/api/v1/saude", () => {
      c.saude += 1;
      return HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 });
    }),
    http.post("*/api/v1/importacoes", () => {
      c.envios += 1;
      return HttpResponse.json(RESUMO_FALSO, { status: 201 });
    }),
    http.delete("*/api/v1/importacoes/:id", ({ params }) => {
      c.desfazer.push(Number(params.id));
      return new HttpResponse(null, { status: 204 });
    }),
    // Outras telas podem ser abertas ao navegar: respostas vazias.
    http.get("*/api/v1/meses", () => HttpResponse.json([])),
    http.get("*/api/v1/categorias", () => HttpResponse.json([])),
    http.get("*/api/v1/transacoes", () =>
      HttpResponse.json({ itens: [], total: 0, pagina: 1, por_pagina: 50 }),
    ),
  ];
}
