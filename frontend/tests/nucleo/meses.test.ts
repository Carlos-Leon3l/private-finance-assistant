import { describe, expect, it } from "vitest";
import type { Mes, Resumo } from "../../src/nucleo";
import {
  caminhoRevisarPendentes,
  caminhoTransacoes,
  contarLacunas,
  cruzaAno,
  ehMesValido,
  escolherMes,
  gastosPorCategoria,
  indiceMes,
  janelaEvolucao,
  lerMes,
  mesDaData,
  mesDoIndice,
  ordenarMaisRecentes,
  periodoDoMes,
  plural,
  rotuloMes,
  rotuloMesCurto,
  rotuloMesTitulo,
  situacaoDoMes,
  soNeutras,
} from "../../src/nucleo/dominio/meses";

/** Mes FALSO com movimento do dia 1 ao ultimo (valores inventados). */
function mes(texto: string, extra: Partial<Mes> = {}): Mes {
  const [ano, m] = texto.split("-").map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return {
    mes: texto,
    quantidade: 10,
    entradas: 100_000,
    saidas: 80_000,
    saldo_mes: 20_000,
    no_vermelho: false,
    primeira_data: `${texto}-01`,
    ultima_data: `${texto}-${String(ultimo).padStart(2, "0")}`,
    ...extra,
  };
}

const lacunas = (pontos: ReturnType<typeof janelaEvolucao>) =>
  pontos.map((p) => `${p.mes}:${p.dados === null ? "lacuna" : p.dados.entradas}`);

describe("meses AAAA-MM", () => {
  it("le e valida", () => {
    expect(lerMes("2026-11")).toEqual({ ano: 2026, mes: 11 });
    for (const ruim of ["2026-13", "2026-00", "2026-1", "26-11", "2026-11-01", "", null, "abc"]) {
      expect(ehMesValido(ruim)).toBe(false);
    }
    expect(lerMes("0000-05")).toBeNull();
  });

  it("indice continuo atravessa a virada do ano", () => {
    expect(indiceMes({ ano: 2026, mes: 1 }) - indiceMes({ ano: 2025, mes: 12 })).toBe(1);
    expect(mesDoIndice(indiceMes({ ano: 2025, mes: 12 }) + 1)).toBe("2026-01");
    expect(mesDaData({ ano: 2026, mes: 3, dia: 31 })).toBe("2026-03");
  });

  it("ordena do mais recente ao mais antigo, sem repetidos nem invalidos", () => {
    const ordenados = ordenarMaisRecentes([
      mes("2024-03"),
      mes("2026-11"),
      { ...mes("2026-01"), mes: "lixo" },
      mes("2025-12"),
      mes("2026-11"),
    ]);
    expect(ordenados.map((m) => m.mes)).toEqual(["2026-11", "2025-12", "2024-03"]);
  });

  it("rotulos em pt-BR", () => {
    expect(rotuloMes("2026-03")).toBe("março de 2026");
    expect(rotuloMesTitulo("2026-03")).toBe("Março de 2026");
    expect(rotuloMesCurto("2026-01")).toBe("jan");
    expect(rotuloMesCurto("2026-01", true)).toBe("jan/26");
    expect(() => rotuloMes("2026-13")).toThrow(RangeError);
  });
});

describe("mes padrao e ?mes=", () => {
  const lista = [mes("2024-02"), mes("2026-10"), mes("2025-06")];

  it("sem pedido: o mais recente COM movimento (nao o do calendario)", () => {
    expect(escolherMes(lista)).toBe("2026-10");
    expect(escolherMes(lista, null)).toBe("2026-10");
  });

  it("pedido valido e existente vale, inclusive mes antigo", () => {
    expect(escolherMes(lista, "2024-02")).toBe("2024-02");
  });

  it("pedido invalido ou sem movimento cai no padrao", () => {
    expect(escolherMes(lista, "2026-13")).toBe("2026-10");
    expect(escolherMes(lista, "2026-11")).toBe("2026-10");
    expect(escolherMes(lista, "<script>")).toBe("2026-10");
  });

  it("sem meses: undefined", () => {
    expect(escolherMes([], "2026-10")).toBeUndefined();
  });
});

describe("periodo e situacao do mes", () => {
  it("mes parcial mostra movimentos de DD/MM a DD/MM", () => {
    const outubro = mes("2026-10", { primeira_data: "2026-10-15", ultima_data: "2026-10-31" });
    expect(periodoDoMes(outubro)).toEqual({
      parcial: true,
      texto: "movimentos de 15/10 a 31/10",
    });
    const novembro = mes("2026-11", { primeira_data: "2026-11-01", ultima_data: "2026-11-14" });
    expect(periodoDoMes(novembro).parcial).toBe(true);
  });

  it("mes inteiro nao e parcial (fevereiro bissexto incluso)", () => {
    expect(periodoDoMes(mes("2028-02")).parcial).toBe(false);
    expect(mes("2028-02").ultima_data).toBe("2028-02-29");
  });

  it("datas invalidas nao quebram", () => {
    expect(periodoDoMes(mes("2026-10", { primeira_data: "x" }))).toEqual({
      parcial: false,
      texto: null,
    });
  });

  it("selos: em andamento so no mes corrente; inicio/fim do historico", () => {
    const lista = [mes("2026-11"), mes("2026-09"), mes("2025-01")];
    const hoje = { ano: 2026, mes: 11, dia: 30 };
    expect(situacaoDoMes(lista, "2026-11", hoje)).toMatchObject({
      emAndamento: true,
      fimHistorico: true,
      inicioHistorico: false,
    });
    expect(situacaoDoMes(lista, "2026-09", hoje)).toMatchObject({
      emAndamento: false,
      fimHistorico: false,
      inicioHistorico: false,
    });
    expect(situacaoDoMes(lista, "2025-01", hoje)).toMatchObject({
      emAndamento: false,
      inicioHistorico: true,
    });
    // Mais recente importado nao e o mes corrente: sem selo "em andamento".
    expect(situacaoDoMes(lista, "2026-11", { ano: 2027, mes: 1, dia: 2 }).emAndamento).toBe(false);
  });

  it("um mes so e inicio e fim ao mesmo tempo", () => {
    const s = situacaoDoMes([mes("2024-05")], "2024-05", { ano: 2026, mes: 11, dia: 30 });
    expect(s.inicioHistorico && s.fimHistorico).toBe(true);
  });
});

describe("evolucao com lacunas explicitas", () => {
  it("buraco de varios meses vira lacuna (null), nunca zero", () => {
    const pontos = janelaEvolucao([mes("2026-02"), mes("2026-06")], "2026-06");
    expect(lacunas(pontos)).toEqual([
      "2026-02:100000",
      "2026-03:lacuna",
      "2026-04:lacuna",
      "2026-05:lacuna",
      "2026-06:100000",
    ]);
    expect(contarLacunas(pontos)).toBe(3);
    expect(pontos.every((p) => p.dados === null || p.dados.entradas !== 0)).toBe(true);
  });

  it("virada de ano", () => {
    const pontos = janelaEvolucao([mes("2025-11"), mes("2026-02")], "2026-02");
    expect(pontos.map((p) => p.mes)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(contarLacunas(pontos)).toBe(2);
    expect(cruzaAno(pontos)).toBe(true);
  });

  it("um mes so", () => {
    const pontos = janelaEvolucao([mes("2026-11")], "2026-11");
    expect(lacunas(pontos)).toEqual(["2026-11:100000"]);
    expect(cruzaAno(pontos)).toBe(false);
  });

  it("mais de 12 meses: so os 12 ultimos ate a referencia", () => {
    const todos = Array.from({ length: 20 }, (_, i) => mes(mesDoIndice(2025 * 12 + i)));
    const pontos = janelaEvolucao(todos, "2026-08");
    expect(pontos).toHaveLength(12);
    expect(pontos[0]?.mes).toBe("2025-09");
    expect(pontos[11]?.mes).toBe("2026-08");
    expect(contarLacunas(pontos)).toBe(0);
  });

  it("janela de 12 com dado antigo fora dela: lacunas do inicio sao reais", () => {
    const pontos = janelaEvolucao([mes("2024-01"), mes("2026-10"), mes("2026-11")], "2026-11");
    expect(pontos).toHaveLength(12);
    expect(pontos[0]?.mes).toBe("2025-12");
    expect(contarLacunas(pontos)).toBe(10);
  });

  it("referencia antiga: meses posteriores ficam de fora", () => {
    const pontos = janelaEvolucao([mes("2024-01"), mes("2024-03"), mes("2026-11")], "2024-03");
    expect(lacunas(pontos)).toEqual(["2024-01:100000", "2024-02:lacuna", "2024-03:100000"]);
  });

  it("valores sao os da API, sem recalculo", () => {
    const m = mes("2026-11", { entradas: 2_147_483_648, saidas: 1, saldo_mes: 42 });
    const [p] = janelaEvolucao([m], "2026-11");
    expect(p?.dados).toBe(m);
  });

  it("entradas invalidas", () => {
    expect(janelaEvolucao([], "2026-11")).toEqual([]);
    expect(janelaEvolucao([mes("2026-11")], "lixo")).toEqual([]);
    expect(janelaEvolucao([mes("2026-11")], "2026-01")).toEqual([]);
    expect(() => janelaEvolucao([mes("2026-11")], "2026-11", 0)).toThrow(RangeError);
  });
});

function resumo(extra: Partial<Resumo> = {}): Resumo {
  return {
    mes: "2026-11",
    entradas: 0,
    saidas: 0,
    saldo_mes: 0,
    no_vermelho: false,
    neutras: 0,
    por_categoria: [],
    sem_categoria: { quantidade: 0, entradas: 0, saidas: 0 },
    possiveis_duplicatas: 0,
    saldos_informados: [],
    ...extra,
  };
}

describe("gastos por categoria", () => {
  it("so categorias de saida + sem categoria, maiores primeiro, valores intactos", () => {
    const r = resumo({
      por_categoria: [
        {
          categoria_id: 1,
          nome: "Mercado",
          tipo: "saida",
          total_centavos: 5_000,
          percentual: null,
          quantidade: 2,
        },
        {
          categoria_id: 2,
          nome: "Salário",
          tipo: "entrada",
          total_centavos: 900_000,
          percentual: null,
          quantidade: 1,
        },
        {
          categoria_id: 3,
          nome: "Moradia",
          tipo: "saida",
          total_centavos: 90_000,
          percentual: null,
          quantidade: 1,
        },
        {
          categoria_id: 4,
          nome: "Aplicação",
          tipo: "neutra",
          total_centavos: -50_000,
          percentual: null,
          quantidade: 1,
        },
        {
          categoria_id: 5,
          nome: "Estorno",
          tipo: "saida",
          total_centavos: -1_000,
          percentual: null,
          quantidade: 1,
        },
      ],
      sem_categoria: { quantidade: 3, entradas: 0, saidas: 7_000 },
    });
    expect(gastosPorCategoria(r)).toEqual([
      { chave: "c3", rotulo: "Moradia", centavos: 90_000 },
      { chave: "sem-categoria", rotulo: "Sem categoria", centavos: 7_000 },
      { chave: "c1", rotulo: "Mercado", centavos: 5_000 },
      { chave: "c5", rotulo: "Estorno", centavos: -1_000 },
    ]);
  });

  it("mes so com neutras", () => {
    const neutra = resumo({
      neutras: -50_000,
      por_categoria: [
        {
          categoria_id: 4,
          nome: "Transferência",
          tipo: "neutra",
          total_centavos: -50_000,
          percentual: null,
          quantidade: 2,
        },
      ],
    });
    expect(soNeutras(neutra)).toBe(true);
    expect(soNeutras(resumo({ entradas: 1 }))).toBe(false);
    expect(soNeutras(resumo())).toBe(false);
  });
});

describe("textos e atalhos", () => {
  it("plural", () => {
    expect(plural(1, "transação", "transações")).toBe("1 transação");
    expect(plural(3, "transação", "transações")).toBe("3 transações");
  });

  it("caminho para Transacoes filtradas segue o contrato de URL", () => {
    expect(caminhoTransacoes({ mes: "2026-11", estado: "sem_categoria" })).toBe(
      "/transacoes?estado=sem_categoria&mes=2026-11",
    );
    expect(caminhoTransacoes({ mes: "2026-11" })).toBe("/transacoes?mes=2026-11");
    expect(caminhoRevisarPendentes("2026-11")).toBe(
      "/transacoes?estado=pendente_revisao&mes=2026-11",
    );
    expect(caminhoTransacoes({ mes: "2026-11", duplicatas: true })).toBe(
      "/transacoes?duplicatas=1&mes=2026-11",
    );
  });
});
