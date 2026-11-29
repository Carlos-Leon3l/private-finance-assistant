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
    valores: { entradas: 642_000, saidas: 588_310 },
  },
  {
    chave: "2026-06",
    rotulo: "jun",
    rotuloCompleto: "junho de 2026",
    valores: { entradas: 642_000, saidas: 671_455 },
  },
  {
    chave: "2026-07",
    rotulo: "jul",
    rotuloCompleto: "julho de 2026",
    valores: { entradas: 698_500, saidas: 602_190 },
  },
  { chave: "2026-08", rotulo: "ago", rotuloCompleto: "agosto de 2026", valores: null },
  {
    chave: "2026-09",
    rotulo: "set",
    rotuloCompleto: "setembro de 2026",
    valores: { entradas: 642_000, saidas: 559_820 },
  },
  {
    chave: "2026-10",
    rotulo: "out",
    rotuloCompleto: "outubro de 2026",
    valores: { entradas: 715_000, saidas: 640_075 },
  },
  {
    chave: "2026-11",
    rotulo: "nov",
    rotuloCompleto: "novembro de 2026",
    valores: { entradas: 321_000, saidas: 398_440 },
    nota: "parcial",
  },
];

export const COLUNA_VALORES: readonly number[] = [1_284_990, -45_000, 7_910, 2_147_483_648, -1, 0];
