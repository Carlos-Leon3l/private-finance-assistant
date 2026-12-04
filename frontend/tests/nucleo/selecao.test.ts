import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Analise } from "../../src/nucleo";
import {
  type FiltroPainel,
  selecionarCartoes,
  selecionarCategorias,
  selecionarEvolucao,
  selecionarInsights,
  selecionarMetas,
  selecionarQuantidade,
  selecionarSeries,
} from "../../src/nucleo/dominio/selecao";

// Numeros ficticios "esquisitos": nenhuma soma/diferenca deles coincide com outro campo.
const ANALISE: Analise = {
  de: "2026-09-01",
  ate: "2026-11-30",
  meses: [
    mes("2026-09", 1_000_003, 700_007, 300_011, 40_013, false, 5),
    mes("2026-10", 1_100_009, 810_019, 290_021, 0, false, 7),
    { ...mes("2026-11", 0, 0, 0, 0, false, 0), sem_extrato: true },
  ],
  categorias: [
    cat(1, "Mercado", 600_031, 9, "40.17"),
    cat(4, "Restaurantes", 420_037, 3, "28.12"),
    cat(8, "Educação", 0, 0, null),
  ],
  celulas: [
    celula("2026-09", 1, 200_041, 4),
    celula("2026-10", 1, 400_043, 5),
    celula("2026-10", 4, 300_047, 2),
    celula("2026-10", null, 15_053, 1),
  ],
  sem_categoria: { entradas: 0, quantidade: 1, saidas: 15_053 },
  totais: {
    entradas: 2_100_012,
    saidas: 1_510_026,
    saldo: 589_986,
    investido: { aplicado: 90_059, resgatado: 50_061, liquido: 40_013 },
  },
  comparativo: null,
  orcamentos: [
    {
      categoria_id: 4,
      limite_periodo: 150_000,
      gasto: 420_037,
      restante_centavos: -270_037,
      percentual: "280.02",
      situacao: "estourou",
    },
    {
      categoria_id: 1,
      limite_periodo: 900_000,
      gasto: 600_031,
      restante_centavos: 299_969,
      percentual: "66.67",
      situacao: "ok",
    },
    {
      categoria_id: 8,
      limite_periodo: 90_000,
      gasto: 80_000,
      restante_centavos: 10_000,
      percentual: "88.89",
      situacao: "atencao",
    },
  ],
  insights: [
    { tipo: "recorrente", categoria_id: 1, descricao: "Feira", valor_centavos: 5_000 },
    {
      tipo: "categoria_acima_media",
      categoria_id: 4,
      valor_centavos: 300_047,
      referencia_centavos: 150_001,
      variacao: "100.03",
    },
    {
      tipo: "meta_estourada",
      categoria_id: 4,
      valor_centavos: 420_037,
      referencia_centavos: 150_000,
      variacao: "280.02",
    },
    {
      tipo: "maiores_gastos",
      itens: [
        {
          transacao_id: 1,
          data: "2026-10-05",
          descricao: "A",
          categoria_id: 4,
          valor_centavos: 90_001,
        },
        {
          transacao_id: 2,
          data: "2026-09-05",
          descricao: "B",
          categoria_id: 1,
          valor_centavos: 80_003,
        },
        {
          transacao_id: 3,
          data: "2026-10-09",
          descricao: "C",
          categoria_id: 1,
          valor_centavos: 70_009,
        },
      ],
    },
  ],
  recorrentes: { quantidade: 1, total_mensal_centavos: 5_000 },
};

function mes(
  m: string,
  entradas: number,
  saidas: number,
  saldo: number,
  investido: number,
  parcial: boolean,
  quantidade: number,
) {
  return {
    mes: m,
    entradas,
    saidas,
    saldo,
    neutras: 0,
    investido_liquido: investido,
    quantidade,
    parcial,
    sem_extrato: false,
  };
}
function cat(
  id: number,
  nome: string,
  total: number,
  quantidade: number,
  percentual: string | null,
) {
  return {
    categoria_id: id,
    nome,
    tipo: "saida" as const,
    total_centavos: total,
    quantidade,
    percentual,
  };
}
function celula(m: string, id: number | null, total: number, quantidade: number) {
  return { mes: m, categoria_id: id, tipo: "saida" as const, total_centavos: total, quantidade };
}

/** Todo numero que o payload carrega (campos de dinheiro). */
function numerosDoPayload(): Set<number> {
  const achados = new Set<number>([0]);
  const visitar = (v: unknown, chave = "") => {
    if (typeof v === "number") {
      if (chave !== "quantidade" && chave !== "categoria_id" && chave !== "transacao_id") {
        achados.add(v);
      }
    } else if (Array.isArray(v)) {
      for (const x of v) visitar(x, chave);
    } else if (v !== null && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) visitar(x, k);
    }
  };
  visitar(ANALISE);
  return achados;
}

function numerosDaSaida(v: unknown, chave = "", saida: number[] = []): number[] {
  if (typeof v === "number") {
    if (!["quantidade", "id", "categoria_id", "transacao_id"].includes(chave)) saida.push(v);
  } else if (Array.isArray(v)) {
    for (const x of v) numerosDaSaida(x, chave, saida);
  } else if (v !== null && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) numerosDaSaida(x, k, saida);
  }
  return saida;
}

const FILTROS: FiltroPainel[] = [
  { categoria: null, foco: null },
  { categoria: null, foco: "2026-10" },
  { categoria: 1, foco: null },
  { categoria: 1, foco: "2026-10" },
  { categoria: 4, foco: "2026-09" },
  { categoria: 8, foco: null },
];

describe("selecao: so seleciona, nunca calcula dinheiro", () => {
  it("todo valor exibido e identico a um campo do payload (todas as combinacoes de filtro)", () => {
    const permitidos = numerosDoPayload();
    for (const f of FILTROS) {
      const saidas = [
        selecionarCartoes(ANALISE, f),
        selecionarSeries(ANALISE, f.categoria),
        selecionarEvolucao(ANALISE, f.categoria),
        selecionarCategorias(ANALISE, f.foco),
        selecionarMetas(ANALISE),
        selecionarInsights(ANALISE, f),
      ];
      for (const n of numerosDaSaida(saidas)) {
        expect(permitidos.has(n), `${JSON.stringify(f)} -> ${n}`).toBe(true);
      }
    }
  });

  it("o codigo de selecao nao tem aritmetica de dinheiro", () => {
    // Fora a contagem de lancamentos (ultima funcao do arquivo; nao e dinheiro).
    const fonte = (
      readFileSync("src/nucleo/dominio/selecao.ts", "utf8").split(
        "export function selecionarQuantidade",
      )[0] ?? ""
    )
      .split("\n")
      .filter(
        (l) =>
          !l.trim().startsWith("*") && !l.trim().startsWith("//") && !l.trim().startsWith("/*"),
      )
      .join("\n");
    expect(fonte).not.toMatch(/\.reduce\(/);
    expect(fonte).not.toMatch(/[+\-*/]=/);
    // `+`/`-`/`*`/`/` entre operandos (ignora ++, tipos de uniao, regex e comentarios de bloco)
    expect(fonte).not.toMatch(/[\w)\]]\s[+*/-]\s[\w(]/);
  });
});

describe("cartoes", () => {
  it("periodo: totais do payload; investido com aplicado/resgatado", () => {
    const c = selecionarCartoes(ANALISE, { categoria: null, foco: null });
    expect(c.escopo).toBe("periodo");
    expect(c.entradas).toEqual({ aplica: true, centavos: 2_100_012 });
    expect(c.saidas).toEqual({ aplica: true, centavos: 1_510_026 });
    expect(c.saldo).toEqual({ aplica: true, centavos: 589_986 });
    expect(c.investido).toEqual({
      cartao: { aplica: true, centavos: 40_013 },
      aplicado: 90_059,
      resgatado: 50_061,
    });
  });
  it("mes em foco: a linha meses[foco]", () => {
    const c = selecionarCartoes(ANALISE, { categoria: null, foco: "2026-10" });
    expect(c.escopo).toBe("mes");
    expect(c.entradas).toEqual({ aplica: true, centavos: 1_100_009 });
    expect(c.saidas).toEqual({ aplica: true, centavos: 810_019 });
    expect(c.investido.cartao).toEqual({ aplica: true, centavos: 0 });
    expect(c.investido.aplicado).toBeUndefined();
  });
  it("categoria: Saidas = categorias[]; os demais nao se aplicam", () => {
    const c = selecionarCartoes(ANALISE, { categoria: 4, foco: null });
    expect(c.escopo).toBe("categoria");
    expect(c.saidas).toEqual({ aplica: true, centavos: 420_037 });
    for (const k of ["entradas", "saldo"] as const) {
      expect(c[k].aplica).toBe(false);
    }
    expect(c.investido.cartao.aplica).toBe(false);
  });
  it("categoria + foco = celula; sem celula = zero literal", () => {
    expect(selecionarCartoes(ANALISE, { categoria: 1, foco: "2026-10" }).saidas).toEqual({
      aplica: true,
      centavos: 400_043,
    });
    expect(selecionarCartoes(ANALISE, { categoria: 4, foco: "2026-09" }).saidas).toEqual({
      aplica: true,
      centavos: 0,
    });
  });
  it("sem nenhum movimento de investimento: nao se aplica (—)", () => {
    const sem = {
      ...ANALISE,
      totais: { ...ANALISE.totais, investido: { aplicado: 0, resgatado: 0, liquido: 0 } },
    };
    expect(selecionarCartoes(sem, { categoria: null, foco: null }).investido.cartao.aplica).toBe(
      false,
    );
  });
});

describe("series, evolucao, categorias, metas, insights", () => {
  it("series ignoram meses sem extrato; categoria usa celulas (0 sem celula)", () => {
    const s = selecionarSeries(ANALISE, 4);
    expect(s.entradas).toEqual([1_000_003, 1_100_009]);
    expect(s.investido).toEqual([40_013, 0]);
    expect(s.categoria).toEqual([0, 300_047]);
    expect(selecionarSeries(ANALISE, null).categoria).toEqual([]);
  });
  it("evolucao traz todos os meses, lacuna marcada", () => {
    const e = selecionarEvolucao(ANALISE, 1);
    expect(e.map((p) => [p.mes, p.semExtrato, p.serie])).toEqual([
      ["2026-09", false, 200_041],
      ["2026-10", false, 400_043],
      ["2026-11", true, 0],
    ]);
  });
  it("categorias: periodo (com sem categoria) ou mes em foco, maiores primeiro", () => {
    const p = selecionarCategorias(ANALISE, null);
    expect(p.map((l) => [l.nome, l.centavos])).toEqual([
      ["Mercado", 600_031],
      ["Restaurantes", 420_037],
      ["Sem categoria", 15_053],
    ]);
    expect(p[0]?.percentual).toBe("40.17");
    const f = selecionarCategorias(ANALISE, "2026-10");
    expect(f.map((l) => [l.nome, l.centavos])).toEqual([
      ["Mercado", 400_043],
      ["Restaurantes", 300_047],
      ["Sem categoria", 15_053],
    ]);
    expect(f[0]?.percentual).toBeNull();
  });
  it("metas: estouradas primeiro", () => {
    expect(selecionarMetas(ANALISE).map((m) => m.categoria_id)).toEqual([4, 8, 1]);
  });
  it("insights ordenados por prioridade e filtrados por categoria; maiores por categoria e mes", () => {
    const todos = selecionarInsights(ANALISE, { categoria: null, foco: null });
    expect(todos.insights.map((i) => i.tipo)).toEqual([
      "meta_estourada",
      "categoria_acima_media",
      "recorrente",
    ]);
    expect(todos.maiores).toHaveLength(3);
    const cat1 = selecionarInsights(ANALISE, { categoria: 1, foco: "2026-10" });
    expect(cat1.insights.map((i) => i.tipo)).toEqual(["recorrente"]);
    expect(cat1.maiores.map((g) => g.transacao_id)).toEqual([3]);
  });
  it("quantidade de lancamentos do recorte", () => {
    expect(selecionarQuantidade(ANALISE, { categoria: null, foco: null })).toBe(12);
    expect(selecionarQuantidade(ANALISE, { categoria: null, foco: "2026-10" })).toBe(7);
    expect(selecionarQuantidade(ANALISE, { categoria: 1, foco: null })).toBe(9);
    expect(selecionarQuantidade(ANALISE, { categoria: 1, foco: "2026-10" })).toBe(5);
    expect(selecionarQuantidade(ANALISE, { categoria: 4, foco: "2026-09" })).toBe(0);
  });
});
