/**
 * Valores FALSOS so para a prancha de estilo (nada vem da API nem de extrato real).
 */
import type { ItemBarra, MesGrafico } from "../../graficos";

export const GASTOS_POR_CATEGORIA: readonly ItemBarra[] = [
  { chave: "moradia", rotulo: "Moradia", centavos: 215_000 },
  { chave: "mercado", rotulo: "Mercado", centavos: 128_490 },
  { chave: "transporte", rotulo: "Transporte", centavos: 61_240 },
  { chave: "restaurantes", rotulo: "Restaurantes e delivery", centavos: 49_875 },
  { chave: "saude", rotulo: "Saúde", centavos: 35_620 },
  { chave: "lazer", rotulo: "Lazer", centavos: 21_000 },
  { chave: "assinaturas", rotulo: "Assinaturas", centavos: 11_970 },
  { chave: "outros", rotulo: "Outros", centavos: 8_635 },
];

export const EVOLUCAO_MENSAL: readonly MesGrafico[] = [
  {
    chave: "2026-05",
    rotulo: "mai",
    rotuloCompleto: "maio de 2026",
    valores: { entradas: 642_000, saidas: 588_310, saldo: 53_690 },
  },
  {
    chave: "2026-06",
    rotulo: "jun",
    rotuloCompleto: "junho de 2026",
    valores: { entradas: 642_000, saidas: 671_455, saldo: -29_455 },
  },
  {
    chave: "2026-07",
    rotulo: "jul",
    rotuloCompleto: "julho de 2026",
    valores: { entradas: 698_500, saidas: 602_190, saldo: 96_310 },
  },
  { chave: "2026-08", rotulo: "ago", rotuloCompleto: "agosto de 2026", valores: null },
  {
    chave: "2026-09",
    rotulo: "set",
    rotuloCompleto: "setembro de 2026",
    valores: { entradas: 642_000, saidas: 559_820, saldo: 82_180 },
  },
  {
    chave: "2026-10",
    rotulo: "out",
    rotuloCompleto: "outubro de 2026",
    valores: { entradas: 715_000, saidas: 640_075, saldo: 74_925 },
  },
  {
    chave: "2026-11",
    rotulo: "nov",
    rotuloCompleto: "novembro de 2026",
    valores: { entradas: 321_000, saidas: 398_440, saldo: -77_440 },
    nota: "parcial",
  },
];

export const COLUNA_VALORES: readonly number[] = [1_284_990, -45_000, 7_910, 2_147_483_648, -1, 0];

/** Gastos por categoria com cor, meta do periodo e apoio (ranking interativo). */
export const CATEGORIAS_INTERATIVAS: readonly ItemBarra[] = [
  {
    chave: "moradia",
    rotulo: "Moradia",
    centavos: 215_000,
    cor: "var(--cor-serie-1)",
    meta: 220_000,
    detalhe: "34% · 3 lanç.",
  },
  {
    chave: "mercado",
    rotulo: "Mercado",
    centavos: 128_490,
    cor: "var(--cor-serie-2)",
    meta: 100_000,
    detalhe: "20% · 21 lanç.",
  },
  {
    chave: "transporte",
    rotulo: "Transporte",
    centavos: 61_240,
    cor: "var(--cor-serie-3)",
    detalhe: "10% · 12 lanç.",
  },
  {
    chave: "restaurantes",
    rotulo: "Restaurantes e delivery",
    centavos: 49_875,
    cor: "var(--cor-serie-4)",
    meta: 60_000,
    detalhe: "8% · 9 lanç.",
  },
  {
    chave: "outros",
    rotulo: "Outros",
    centavos: 8_635,
    cor: "var(--cor-alerta)",
    detalhe: "1% · 4 lanç.",
    selo: "revisar",
  },
];

/** Gasto mensal so de Mercado (modo de serie unica, com linha de meta). */
export const MERCADO_POR_MES: readonly MesGrafico[] = EVOLUCAO_MENSAL.map((m, i) => ({
  ...m,
  serie: m.valores === null ? 0 : ([96_200, 118_400, 104_000, 0, 91_350, 128_490, 61_000][i] ?? 0),
}));

/** Series das sparklines (valores falsos, 12 pontos). */
export const TENDENCIAS = {
  entradas: [610, 615, 642, 642, 642, 698, 0, 642, 715, 640, 700, 715],
  saidas: [540, 560, 588, 671, 602, 0, 560, 640, 598, 612, 640, 640],
  saldo: [70, 55, 54, -29, 96, 0, 82, 0, 117, 28, 60, 75],
  investido: [20, 20, 35, 35, 50, 50, 50, 70, 70, 90, 110, 120],
} as const;
