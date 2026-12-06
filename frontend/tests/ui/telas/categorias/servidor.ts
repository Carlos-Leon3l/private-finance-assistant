/**
 * API falsa (MSW) das categorias e regras, com estado em memoria. Dados INVENTADOS.
 * Imita as regras do backend: nome unico (sem caixa/acento), protegida nao desativa nem
 * exclui, em uso exige `mover_para` (destino ativo e diferente).
 */
import { HttpResponse, http } from "msw/http";
import type { Categoria, Regra } from "../../../../src/nucleo";

export interface EstadoFalso {
  categorias: Categoria[];
  regras: Regra[];
  /** Metas mensais (centavos), uma por categoria de saida. */
  orcamentos: { categoria_id: number; limite_centavos: number }[];
  /** Ids de categorias com transacoes (exclusao exige destino). */
  emUso: Set<number>;
  /** Ultimas requisicoes de escrita (metodo + caminho + consulta). */
  chamadas: string[];
  /** Se definido, as escritas esperam esta promessa (testar "enviando"). */
  segurar?: Promise<void> | undefined;
}

export function categoriasIniciais(): Categoria[] {
  const c = (
    id: number,
    nome: string,
    tipo: Categoria["tipo"],
    extra: Partial<Categoria> = {},
  ): Categoria => ({
    id,
    nome,
    tipo,
    ativa: true,
    padrao: true,
    protegida: false,
    investimento: false,
    ...extra,
  });
  return [
    c(1, "Mercado", "saida"),
    c(2, "Lazer", "saida"),
    c(3, "Outros", "saida", { protegida: true }),
    c(4, "Salário e Renda", "entrada"),
    c(5, "Outras Entradas", "entrada", { protegida: true }),
    c(6, "Investimentos", "neutra"),
    c(7, "Padaria do Bairro", "saida", { padrao: false }),
    c(8, "Antiga", "saida", { padrao: false, ativa: false }),
  ];
}

export function regrasIniciais(): Regra[] {
  return [
    { id: 11, padrao: "padaria pao quente", sinal: "debito", categoria_id: 7, ativa: true },
    { id: 12, padrao: "empresa ficticia ltda", sinal: "credito", categoria_id: 4, ativa: true },
    { id: 13, padrao: "cinema imaginario", sinal: "debito", categoria_id: 2, ativa: false },
  ];
}

export function novoEstado(parcial: Partial<EstadoFalso> = {}): EstadoFalso {
  return {
    categorias: categoriasIniciais(),
    regras: regrasIniciais(),
    orcamentos: [],
    emUso: new Set([7]),
    chamadas: [],
    ...parcial,
  };
}

const PREFIXO = "urn:assistente:problema:";

export function problema(status: number, codigo: string) {
  return HttpResponse.json(
    { type: `${PREFIXO}${codigo}`, title: "x", status, detail: "texto interno do servidor" },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/\s+/).filter(Boolean).join(" ");

export function handlers(estado: EstadoFalso) {
  const esperar = async () => {
    if (estado.segurar !== undefined) {
      await estado.segurar;
    }
  };
  const registrar = (request: Request) => {
    const url = new URL(request.url);
    estado.chamadas.push(`${request.method} ${url.pathname.replace("/api/v1", "")}${url.search}`);
  };
  const nomeValido = (nome: unknown): string | null => {
    if (typeof nome !== "string") {
      return null;
    }
    const limpo = nome.split(/\s+/).filter(Boolean).join(" ");
    return limpo.length === 0 || limpo.length > 60 ? null : limpo;
  };
  const duplicado = (nome: string, exceto?: number) =>
    estado.categorias.some((c) => c.id !== exceto && normalizar(c.nome) === normalizar(nome));

  return [
    http.get("*/api/v1/categorias", ({ request }) => {
      const todas = new URL(request.url).searchParams.get("incluir_inativas") === "true";
      return HttpResponse.json(estado.categorias.filter((c) => todas || c.ativa));
    }),
    http.post("*/api/v1/categorias", async ({ request }) => {
      registrar(request);
      await esperar();
      const corpo = (await request.json()) as { nome?: unknown; tipo?: Categoria["tipo"] };
      if (corpo.nome === "") {
        return problema(422, "validacao");
      }
      const nome = nomeValido(corpo.nome);
      if (nome === null) {
        return problema(422, "categoria_invalida");
      }
      if (duplicado(nome)) {
        return problema(409, "nome_duplicado");
      }
      const nova: Categoria = {
        id: Math.max(...estado.categorias.map((c) => c.id)) + 1,
        nome,
        tipo: corpo.tipo ?? "saida",
        ativa: true,
        padrao: false,
        protegida: false,
        investimento: false,
      };
      estado.categorias.push(nova);
      return HttpResponse.json(nova, { status: 201 });
    }),
    http.patch("*/api/v1/categorias/:id", async ({ request, params }) => {
      registrar(request);
      await esperar();
      const id = Number(params.id);
      const atual = estado.categorias.find((c) => c.id === id);
      if (atual === undefined) {
        return problema(404, "nao_encontrado");
      }
      const corpo = (await request.json()) as {
        nome?: string;
        ativa?: boolean;
        investimento?: boolean;
      };
      if (corpo.ativa === false && atual.protegida) {
        return problema(422, "categoria_protegida");
      }
      let nome = atual.nome;
      if (corpo.nome !== undefined) {
        const valido = nomeValido(corpo.nome);
        if (valido === null) {
          return problema(422, "categoria_invalida");
        }
        if (duplicado(valido, id)) {
          return problema(409, "nome_duplicado");
        }
        nome = valido;
      }
      const nova = {
        ...atual,
        nome,
        ativa: corpo.ativa ?? atual.ativa,
        investimento: corpo.investimento ?? atual.investimento,
      };
      estado.categorias = estado.categorias.map((c) => (c.id === id ? nova : c));
      return HttpResponse.json(nova);
    }),
    http.delete("*/api/v1/categorias/:id", async ({ request, params }) => {
      registrar(request);
      await esperar();
      const id = Number(params.id);
      const atual = estado.categorias.find((c) => c.id === id);
      if (atual === undefined) {
        return problema(404, "nao_encontrado");
      }
      if (atual.protegida) {
        return problema(422, "categoria_protegida");
      }
      const mover = new URL(request.url).searchParams.get("mover_para");
      if (mover !== null) {
        const destino = estado.categorias.find((c) => c.id === Number(mover));
        if (destino === undefined || !destino.ativa || destino.id === id) {
          return problema(422, "categoria_invalida");
        }
      } else if (estado.emUso.has(id)) {
        return HttpResponse.json(
          {
            type: `${PREFIXO}categoria_em_uso`,
            title: "Conflito",
            status: 409,
            detail: "categoria em uso por 4 transacoes; informe mover_para",
            em_uso: 4,
          },
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      estado.categorias = estado.categorias.filter((c) => c.id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/v1/orcamentos", () => HttpResponse.json(estado.orcamentos)),
    http.put("*/api/v1/orcamentos/:id", async ({ request, params }) => {
      registrar(request);
      await esperar();
      const id = Number(params.id);
      const categoria = estado.categorias.find((c) => c.id === id);
      if (categoria === undefined) {
        return problema(404, "nao_encontrado");
      }
      if (categoria.tipo !== "saida") {
        return problema(422, "categoria_invalida");
      }
      const { limite_centavos } = (await request.json()) as { limite_centavos: unknown };
      if (
        typeof limite_centavos !== "number" ||
        !Number.isSafeInteger(limite_centavos) ||
        limite_centavos < 1
      ) {
        return problema(422, "validacao");
      }
      const nova = { categoria_id: id, limite_centavos };
      estado.orcamentos = [...estado.orcamentos.filter((o) => o.categoria_id !== id), nova];
      return HttpResponse.json(nova);
    }),
    http.delete("*/api/v1/orcamentos/:id", ({ request, params }) => {
      registrar(request);
      const id = Number(params.id);
      estado.orcamentos = estado.orcamentos.filter((o) => o.categoria_id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/v1/regras", () => HttpResponse.json(estado.regras)),
    http.patch("*/api/v1/regras/:id", async ({ request, params }) => {
      registrar(request);
      await esperar();
      const id = Number(params.id);
      const atual = estado.regras.find((r) => r.id === id);
      if (atual === undefined) {
        return problema(404, "nao_encontrado");
      }
      const { ativa } = (await request.json()) as { ativa: boolean };
      const nova = { ...atual, ativa };
      estado.regras = estado.regras.map((r) => (r.id === id ? nova : r));
      return HttpResponse.json(nova);
    }),
    http.delete("*/api/v1/regras/:id", async ({ request, params }) => {
      registrar(request);
      await esperar();
      const id = Number(params.id);
      if (!estado.regras.some((r) => r.id === id)) {
        return problema(404, "nao_encontrado");
      }
      estado.regras = estado.regras.filter((r) => r.id !== id);
      return new HttpResponse(null, { status: 204 });
    }),
    // Fallbacks para o cabecalho (/saude) e navegacao para outras telas:
    // Usuario da sessao (ficticio): a casca mostra o nome no menu da conta.
    http.get("*/api/v1/eu", () =>
      HttpResponse.json({ id: 1, login: "ana", nome: "Ana", papel: "admin" }),
    ),
    http.get("*/api/v1/saude", () =>
      HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 0 }),
    ),
    http.get("*/api/v1/meses", () => HttpResponse.json([])),
    http.get("*/api/v1/transacoes", () =>
      HttpResponse.json({ itens: [], total: 0, pagina: 1, por_pagina: 50 }),
    ),
  ];
}
