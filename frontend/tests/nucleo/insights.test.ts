import { describe, expect, it } from "vitest";
import type { InsightApi } from "../../src/nucleo";
import {
  limitarInsights,
  MAX_INSIGHTS_VISIVEIS,
  MAX_RECORRENTES_VISIVEIS,
  textoDoInsight,
} from "../../src/nucleo/dominio/insights";

const nome = (id: number | null | undefined) => (id === 4 ? "Restaurantes" : "Mercado");
const brl = (t: string | undefined) => t?.replace(/ /g, " ");

describe("textoDoInsight (pt-BR a partir do tipo)", () => {
  it("categoria acima e abaixo da media", () => {
    const acima = textoDoInsight(
      {
        tipo: "categoria_acima_media",
        categoria_id: 4,
        valor_centavos: 90_000,
        referencia_centavos: 60_000,
        variacao: "50.00",
      },
      nome,
    );
    expect(acima?.titulo).toBe("Restaurantes está 50% acima da média dos períodos anteriores.");
    expect(acima?.tom).toBe("saida");
    expect(brl(acima?.detalhe)).toBe("R$ 900,00 agora · média de R$ 600,00");
    const abaixo = textoDoInsight(
      {
        tipo: "categoria_abaixo_media",
        categoria_id: 1,
        valor_centavos: 40_000,
        referencia_centavos: 80_000,
        variacao: "-50.00",
      },
      nome,
    );
    expect(abaixo?.titulo).toBe("Mercado caiu 50% em relação à média dos períodos anteriores.");
    expect(abaixo?.tom).toBe("bom");
  });
  it("metas", () => {
    const e = textoDoInsight(
      {
        tipo: "meta_estourada",
        categoria_id: 4,
        valor_centavos: 62_500,
        referencia_centavos: 50_000,
        variacao: "125.00",
      },
      nome,
    );
    expect(e?.titulo).toBe("Meta de Restaurantes estourada: 125% do limite.");
    expect(brl(e?.detalhe)).toBe("R$ 625,00 de R$ 500,00");
    const a = textoDoInsight(
      {
        tipo: "meta_em_atencao",
        categoria_id: 1,
        valor_centavos: 41_000,
        referencia_centavos: 50_000,
        variacao: "82.00",
      },
      nome,
    );
    expect(a?.titulo).toBe("Meta de Mercado em 82% do limite.");
    expect(a?.tom).toBe("alerta");
  });
  it("recorrente usa a descricao do app; maiores_gastos nao tem frase", () => {
    const r = textoDoInsight(
      {
        tipo: "recorrente",
        categoria_id: 1,
        descricao: "Streaming de vídeo",
        valor_centavos: 3_990,
      },
      nome,
    );
    expect(r?.titulo).toBe("Streaming de vídeo se repete quase todo mês.");
    expect(brl(r?.detalhe)).toBe("Cerca de R$ 39,90 por mês · Mercado");
    expect(textoDoInsight({ tipo: "maiores_gastos" }, nome)).toBeNull();
  });
});

describe("limitarInsights", () => {
  it("corta em 6 e em 3 recorrentes, mantendo a ordem", () => {
    const rec = (n: number): InsightApi => ({ tipo: "recorrente", descricao: `R${n}` });
    const lista: InsightApi[] = [
      { tipo: "meta_estourada" },
      rec(1),
      rec(2),
      rec(3),
      rec(4),
      { tipo: "categoria_acima_media" },
      { tipo: "categoria_abaixo_media" },
      { tipo: "meta_em_atencao" },
    ];
    const r = limitarInsights(lista);
    expect(r.filter((i) => i.tipo === "recorrente")).toHaveLength(MAX_RECORRENTES_VISIVEIS);
    expect(r).toHaveLength(MAX_INSIGHTS_VISIVEIS);
    expect(r[0]?.tipo).toBe("meta_estourada");
  });
});
