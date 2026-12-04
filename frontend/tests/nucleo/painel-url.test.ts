import { describe, expect, it } from "vitest";
import {
  atalhosDePeriodo,
  caminhoTransacoesDoPainel,
  janelaDaEvolucao,
  lerPedidoPainel,
  limitesDoHistorico,
  periodoDoMesInteiro,
  resolverFiltros,
  resolverPeriodo,
  serializarPainel,
} from "../../src/nucleo";

const MESES = [
  { mes: "2026-11", primeira_data: "2026-11-01", ultima_data: "2026-11-14" },
  { mes: "2026-10", primeira_data: "2026-10-01", ultima_data: "2026-10-31" },
  { mes: "2025-03", primeira_data: "2025-03-15", ultima_data: "2025-03-31" },
];
const pedido = (q: string) => lerPedidoPainel(new URLSearchParams(q));

describe("resolverPeriodo", () => {
  it("?mes valido com movimento vale, sem aviso", () => {
    const r = resolverPeriodo(pedido("mes=2026-10"), MESES);
    expect(r?.periodo).toEqual({
      modo: "mes",
      mes: "2026-10",
      de: "2026-10-01",
      ate: "2026-10-31",
    });
    expect(r?.aviso).toBeNull();
  });
  it("sem parametro: mes mais recente, sem aviso", () => {
    const r = resolverPeriodo(pedido(""), MESES);
    expect(r?.periodo).toMatchObject({ modo: "mes", mes: "2026-11" });
    expect(r?.aviso).toBeNull();
  });
  it("?mes invalido ou sem movimento cai no padrao com aviso", () => {
    expect(resolverPeriodo(pedido("mes=banana"), MESES)?.aviso).toContain("não é válido");
    expect(resolverPeriodo(pedido("mes=2026-08"), MESES)?.aviso).toContain("Não há movimentos");
  });
  it("?de&ate valido vira intervalo e vence ?mes", () => {
    const r = resolverPeriodo(pedido("mes=2026-10&de=2025-03-20&ate=2026-10-31"), MESES);
    expect(r?.periodo).toEqual({ modo: "intervalo", de: "2025-03-20", ate: "2026-10-31" });
    expect(r?.aviso).toBeNull();
  });
  it("intervalo invalido, incompleto, invertido ou fora do historico cai no padrao com aviso", () => {
    for (const q of [
      "de=2026-10-31&ate=2026-10-01",
      "de=2026-10-01",
      "ate=2026-10-01",
      "de=2020-01-01&ate=2020-02-01",
      "de=2026-10-01&ate=2026-12-31",
      "de=x&ate=y",
    ]) {
      const r = resolverPeriodo(pedido(q), MESES);
      expect(r?.periodo, q).toMatchObject({ modo: "mes", mes: "2026-11" });
      expect(r?.aviso, q).toContain("período pedido");
    }
  });
  it("sem meses importados: null", () => {
    expect(resolverPeriodo(pedido(""), [])).toBeNull();
  });
});

describe("resolverFiltros", () => {
  const ctx = { categorias: new Set([1, 4]), mesesDoPeriodo: new Set(["2026-09", "2026-10"]) };
  const intervalo = { modo: "intervalo", de: "2026-09-01", ate: "2026-10-31" } as const;
  it("aceita categoria conhecida e foco do periodo", () => {
    expect(resolverFiltros(pedido("categoria=4&foco=2026-10"), intervalo, ctx)).toEqual({
      categoria: 4,
      foco: "2026-10",
      avisos: [],
    });
  });
  it("ignora com aviso: categoria inexistente/malformada e foco fora do periodo", () => {
    for (const q of [
      "categoria=99",
      "categoria=abc",
      "categoria=1.5",
      "categoria=-1",
      "categoria=0",
    ]) {
      const r = resolverFiltros(pedido(q), intervalo, ctx);
      expect(r.categoria, q).toBeNull();
      expect(r.avisos, q).toHaveLength(1);
    }
    for (const q of ["foco=2026-12", "foco=lixo"]) {
      const r = resolverFiltros(pedido(q), intervalo, ctx);
      expect(r.foco, q).toBeNull();
      expect(r.avisos, q).toHaveLength(1);
    }
  });
  it("categoria de entrada recebe um aviso proprio (nao e de saida)", () => {
    const comEntrada = { ...ctx, naoSaida: new Set([9]) };
    const r = resolverFiltros(pedido("categoria=9"), intervalo, comEntrada);
    expect(r.categoria).toBeNull();
    expect(r.avisos).toEqual([expect.stringContaining("não é uma categoria de saída")]);
  });
  it("foco no modo mes nao existe", () => {
    const r = resolverFiltros(pedido("foco=2026-10"), periodoDoMesInteiro("2026-10"), ctx);
    expect(r.foco).toBeNull();
    expect(r.avisos).toHaveLength(1);
  });
});

describe("serializacao e atalhos", () => {
  it("mes OU de/ate, mais categoria e foco", () => {
    expect(
      serializarPainel(periodoDoMesInteiro("2026-10"), { categoria: null, foco: null }).toString(),
    ).toBe("mes=2026-10");
    expect(
      serializarPainel(
        { modo: "intervalo", de: "2026-01-01", ate: "2026-11-30" },
        { categoria: 4, foco: "2026-10" },
      ).toString(),
    ).toBe("de=2026-01-01&ate=2026-11-30&categoria=4&foco=2026-10");
  });
  it("periodo de um mes inteiro respeita bissexto", () => {
    expect(periodoDoMesInteiro("2024-02")).toMatchObject({ de: "2024-02-01", ate: "2024-02-29" });
  });
  it("janela da evolucao: 12 meses terminando no mes, sem passar do historico", () => {
    expect(janelaDaEvolucao("2026-11", "2024-12")).toEqual({ de: "2025-12-01", ate: "2026-11-30" });
    expect(janelaDaEvolucao("2026-03", "2026-01")).toEqual({ de: "2026-01-01", ate: "2026-03-31" });
    expect(janelaDaEvolucao("2026-01", "2026-01")).toEqual({ de: "2026-01-01", ate: "2026-01-31" });
  });
  it("limites do historico", () => {
    expect(limitesDoHistorico(MESES)).toEqual({ min: "2025-03-15", max: "2026-11-14" });
    expect(limitesDoHistorico([])).toBeNull();
  });
  it("atalhos ficam dentro do historico e somem se nao ha extrato", () => {
    const a = atalhosDePeriodo("2025-03-15", "2026-11-14");
    expect(a.map((x) => x.rotulo)).toEqual([
      "Este ano",
      "Ano passado",
      "Últimos 3 meses",
      "Últimos 6 meses",
      "Últimos 12 meses",
    ]);
    expect(a[0]).toEqual({ rotulo: "Este ano", de: "2026-01-01", ate: "2026-11-14" });
    expect(a[1]).toEqual({ rotulo: "Ano passado", de: "2025-03-15", ate: "2025-12-31" });
    expect(a[2]).toMatchObject({ de: "2026-09-01", ate: "2026-11-14" });
    expect(atalhosDePeriodo("2026-10-01", "2026-11-14").map((x) => x.rotulo)).not.toContain(
      "Ano passado",
    );
  });
});

describe("caminhoTransacoesDoPainel", () => {
  it("modo mes", () => {
    expect(
      caminhoTransacoesDoPainel(periodoDoMesInteiro("2026-10"), { categoria: 4, foco: null }),
    ).toBe("/transacoes?categoria_id=4&mes=2026-10");
  });
  it("intervalo, com e sem foco (cortado pelo intervalo)", () => {
    const p = { modo: "intervalo", de: "2026-01-10", ate: "2026-11-30" } as const;
    expect(caminhoTransacoesDoPainel(p, { categoria: null, foco: null })).toBe(
      "/transacoes?ate=2026-11-30&de=2026-01-10",
    );
    expect(caminhoTransacoesDoPainel(p, { categoria: null, foco: "2026-01" })).toBe(
      "/transacoes?ate=2026-01-31&de=2026-01-10",
    );
    expect(caminhoTransacoesDoPainel(p, { categoria: 2, foco: "2026-05" })).toBe(
      "/transacoes?ate=2026-05-31&categoria_id=2&de=2026-05-01",
    );
  });
});
