import { describe, expect, it } from "vitest";
import {
  descreverOrigem,
  descreverValor,
  ESTADO_REVISAR,
  explicarMotivo,
  filtrosParaConsulta,
  filtrosParaUrl,
  juntarPaginas,
  lerFiltrosDaUrl,
  lerIdCategoria,
  mensagemCorrecao,
  mesPadrao,
  normalizarBusca,
  percentualConfianca,
  rotuloMes,
  rotuloMesTitulo,
  TAMANHO_MAXIMO_BUSCA,
  temFiltroAlemDoMes,
  textoCorrecao,
} from "../../src/nucleo/dominio/transacoes";

const url = (q: string) => new URLSearchParams(q);

describe("filtros na URL", () => {
  it("le os filtros validos, incluindo duplicatas", () => {
    expect(
      lerFiltrosDaUrl(
        url("mes=2026-10&categoria=3&estado=pendente_revisao&duplicatas=1&busca=padaria"),
      ),
    ).toEqual({
      mes: "2026-10",
      categoria: 3,
      estado: "pendente_revisao",
      duplicatas: true,
      busca: "padaria",
    });
    expect(lerFiltrosDaUrl(url("duplicatas=true"))).toEqual({ duplicatas: true });
    expect(lerFiltrosDaUrl(url("duplicatas=0"))).toEqual({});
    expect(lerFiltrosDaUrl(url("duplicatas=sim"))).toEqual({});
  });

  it.each([
    "mes=2026-13",
    "mes=2026-1",
    "mes=0000-05",
    "mes=26-11",
    "mes=2026-11-01",
    "categoria=abc",
    "categoria=0",
    "categoria=-2",
    "categoria=1e3",
    "categoria=0x10",
    "categoria=%201",
    "categoria=99999999999999999",
    "estado=xyz",
    "estado=PENDENTE_REVISAO",
    "busca=",
    "busca=%20%20%20",
  ])("ignora valor invalido sem lancar: %s", (q) => {
    expect(lerFiltrosDaUrl(url(q))).toEqual({});
  });

  it("apara e limita a busca ao tamanho da API", () => {
    expect(normalizarBusca("  mercado  ")).toBe("mercado");
    expect(normalizarBusca("x".repeat(150))).toHaveLength(TAMANHO_MAXIMO_BUSCA);
    expect(normalizarBusca(null)).toBeUndefined();
  });

  it("escreve em ordem fixa e omite o que nao vale (ida e volta)", () => {
    const f = { mes: "2026-11", categoria: 7, estado: "sem_categoria" as const, busca: " luz " };
    const texto = filtrosParaUrl(f).toString();
    expect(texto).toBe("mes=2026-11&categoria=7&estado=sem_categoria&busca=luz");
    expect(lerFiltrosDaUrl(url(texto))).toEqual({ ...f, busca: "luz" });
    expect(filtrosParaUrl({}).toString()).toBe("");
  });

  it("busca com caracteres especiais sobrevive a ida e volta", () => {
    const busca = "<script>&= ação";
    expect(lerFiltrosDaUrl(url(filtrosParaUrl({ busca }).toString())).busca).toBe(busca);
  });

  it("converte para a consulta da API (categoria -> categoria_id, duplicatas -> possivel_duplicata)", () => {
    expect(
      filtrosParaConsulta({ categoria: 3, estado: ESTADO_REVISAR, duplicatas: true }, "2026-11"),
    ).toEqual({
      mes: "2026-11",
      categoria_id: 3,
      estado: "pendente_revisao",
      possivel_duplicata: true,
    });
    expect(filtrosParaConsulta({ mes: "2020-01" }, "2026-11")).toEqual({ mes: "2026-11" });
  });

  it("temFiltroAlemDoMes", () => {
    expect(temFiltroAlemDoMes({ mes: "2026-11" })).toBe(false);
    expect(temFiltroAlemDoMes({ busca: "x" })).toBe(true);
    expect(temFiltroAlemDoMes({ duplicatas: true })).toBe(true);
  });

  it("lerIdCategoria", () => {
    expect(lerIdCategoria("12")).toBe(12);
    expect(lerIdCategoria("")).toBeUndefined();
    expect(lerIdCategoria(null)).toBeUndefined();
  });
});

describe("meses", () => {
  it("mes padrao = mais recente COM movimento, em qualquer ordem", () => {
    expect(
      mesPadrao([
        { mes: "2026-12", quantidade: 0 },
        { mes: "2024-03", quantidade: 5 },
        { mes: "2026-11", quantidade: 2 },
      ]),
    ).toBe("2026-11");
    expect(mesPadrao([])).toBeUndefined();
    expect(mesPadrao([{ mes: "2026-11", quantidade: 0 }])).toBeUndefined();
  });

  it("rotulos em pt-BR", () => {
    expect(rotuloMes("2026-03")).toBe("março de 2026");
    expect(rotuloMesTitulo("2026-11")).toBe("Novembro de 2026");
    expect(() => rotuloMes("2026-13")).toThrow(RangeError);
  });
});

describe("item da lista", () => {
  it("valor com sinal explicito e texto para leitor de tela", () => {
    expect(descreverValor(-8_490)).toEqual({
      tom: "saida",
      texto: "−R$ 84,90",
      completo: "Saída de R$ 84,90",
    });
    expect(descreverValor(715_000)).toEqual({
      tom: "entrada",
      texto: "+R$ 7.150,00",
      completo: "Entrada de R$ 7.150,00",
    });
    expect(descreverValor(0).tom).toBe("neutro");
    expect(descreverValor(-2_147_483_649).texto).toBe("−R$ 21.474.836,49");
  });

  it("confianca 0..1 vira percentual inteiro limitado", () => {
    expect(percentualConfianca(0.874)).toBe(87);
    expect(percentualConfianca(1.2)).toBe(100);
    expect(percentualConfianca(null)).toBeNull();
    expect(percentualConfianca(Number.NaN)).toBeNull();
  });

  it("origem: regra / IA com confianca / voce / estados sem categoria", () => {
    const base = { categoria_id: 1, confianca: null, estado: "classificada" as const };
    expect(descreverOrigem({ ...base, origem: "regra" }).rotulo).toBe("Regra");
    expect(descreverOrigem({ ...base, origem: "usuario" }).rotulo).toBe("Você");
    expect(descreverOrigem({ ...base, origem: "ia", confianca: 0.91 })).toEqual({
      rotulo: "IA · 91%",
      completo: "Classificada pela IA com 91% de confiança",
      tom: "neutro",
    });
    expect(descreverOrigem({ ...base, origem: "ia" }).rotulo).toBe("IA");
    const sem = { categoria_id: null, origem: null, confianca: 0.4 };
    expect(descreverOrigem({ ...sem, estado: "pendente_revisao" })).toMatchObject({
      rotulo: "Revisar",
      tom: "alerta",
    });
    expect(descreverOrigem({ ...sem, estado: "na_fila" }).rotulo).toBe("Na fila");
    expect(descreverOrigem({ ...sem, estado: "sem_categoria" }).rotulo).toBe("Sem categoria");
  });
});

describe("resultado da correcao (CorrecaoDto)", () => {
  it("regra criada com N reaplicadas", () => {
    const m = mensagemCorrecao({ regra_criada: true, reaplicadas: 3, motivo: null });
    expect(textoCorrecao(m)).toBe("Categoria salva. Regra criada, 3 transações reaplicadas.");
    expect(textoCorrecao(mensagemCorrecao({ regra_criada: true, reaplicadas: 1 }))).toBe(
      "Categoria salva. Regra criada, 1 transação reaplicada.",
    );
    expect(mensagemCorrecao({ regra_criada: true, reaplicadas: 0 }).detalhe).toContain(
      "nenhuma outra",
    );
  });

  it("regra recusada mostra o motivo", () => {
    const m = mensagemCorrecao({ regra_criada: false, reaplicadas: 0, motivo: "generica" });
    expect(m.regraRecusada).toBe(true);
    expect(m.detalhe).toContain("genérica demais");
    expect(explicarMotivo("outro_motivo")).toContain("outro_motivo");
  });

  it("sem regra pedida: so 'Categoria salva'", () => {
    expect(textoCorrecao(mensagemCorrecao({ regra_criada: false, reaplicadas: 0 }))).toBe(
      "Categoria salva.",
    );
  });
});

describe("juntarPaginas", () => {
  it("mantem a 1a ocorrencia de cada id, na ordem", () => {
    const a = { id: 1, v: "a" };
    const b = { id: 2, v: "b" };
    const bRepetido = { id: 2, v: "b2" };
    const c = { id: 3, v: "c" };
    expect(juntarPaginas([{ itens: [a, b] }, { itens: [bRepetido, c] }])).toEqual([a, b, c]);
    expect(juntarPaginas([])).toEqual([]);
  });
});
