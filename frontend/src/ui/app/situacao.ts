/**
 * Dados da casca que nao sao saude: mes mais recente, contador "para revisar" e as
 * datas do bloco "Situacao". Funcoes puras no fim; os hooks so compoem consultas existentes.
 */
import type { Importacao, Mes } from "../../nucleo";
import { useMeses, useResumo } from "../hooks";

const ABREVIACAO_MES = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** Mes mais recente de `/meses` (formato AAAA-MM), ou `undefined` sem lancamentos. */
export function mesMaisRecente(meses: readonly Mes[] | undefined): string | undefined {
  let recente: string | undefined;
  for (const m of meses ?? []) {
    if (recente === undefined || m.mes > recente) {
      recente = m.mes;
    }
  }
  return recente;
}

/** "AAAA-MM" -> "dez 24". Entrada fora do formato volta sem mudanca. */
export function mesCurto(mes: string): string {
  const casa = /^(\d{4})-(\d{2})$/.exec(mes);
  if (casa === null) {
    return mes;
  }
  const [, ano = "", numero = ""] = casa;
  const indice = Number(numero) - 1;
  return `${ABREVIACAO_MES[indice] ?? numero} ${ano.slice(2)}`;
}

/** Primeiro e ultimo mes com lancamentos (para "Historico"); `undefined` sem dados. */
export function intervaloMeses(
  meses: readonly Mes[] | undefined,
): { readonly primeiro: string; readonly ultimo: string } | undefined {
  const ordenados = (meses ?? []).map((m) => m.mes).sort();
  const primeiro = ordenados[0];
  const ultimo = ordenados[ordenados.length - 1];
  return primeiro === undefined || ultimo === undefined ? undefined : { primeiro, ultimo };
}

/** Data (dia e mes curtos, ex. "30 nov") da importacao mais recente; `undefined` sem dados. */
export function dataDoUltimoExtrato(
  importacoes: readonly Importacao[] | undefined,
): string | undefined {
  let maisRecente: Date | undefined;
  for (const i of importacoes ?? []) {
    const instante = new Date(i.criada_em);
    if (
      !Number.isNaN(instante.getTime()) &&
      (maisRecente === undefined || instante > maisRecente)
    ) {
      maisRecente = instante;
    }
  }
  if (maisRecente === undefined) {
    return undefined;
  }
  return `${maisRecente.getDate()} ${ABREVIACAO_MES[maisRecente.getMonth()]}`;
}

/**
 * Quantidade de transacoes sem categoria no mes mais recente (`/resumo`). 0 quando nao ha
 * dados, quando a consulta falha ou quando nao ha nada para revisar: o contador nao aparece.
 */
export function useParaRevisar(): number {
  const meses = useMeses();
  const recente = mesMaisRecente(meses.data);
  const resumo = useResumo(recente);
  return resumo.data?.sem_categoria?.quantidade ?? 0;
}
