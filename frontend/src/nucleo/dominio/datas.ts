/**
 * Datas civis `AAAA-MM-DD` (RNF-05).
 *
 * Uma data do extrato e um dia do calendario, nao um instante: nunca passa por
 * `new Date("AAAA-MM-DD")` (que a interpreta como meia-noite UTC e "volta um dia" no
 * Brasil). Tudo aqui e aritmetica de inteiros, independente do fuso do navegador.
 */

export interface DataCivil {
  readonly ano: number;
  readonly mes: number;
  readonly dia: number;
}

export const NOMES_MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

export type NomeMes = (typeof NOMES_MESES)[number];

const PADRAO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

export function ehAnoBissexto(ano: number): boolean {
  return (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
}

export function diasNoMes(ano: number, mes: number): number {
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new RangeError("mes deve estar entre 1 e 12");
  }
  if (mes === 2) {
    return ehAnoBissexto(ano) ? 29 : 28;
  }
  return mes === 4 || mes === 6 || mes === 9 || mes === 11 ? 30 : 31;
}

/**
 * Le `"AAAA-MM-DD"` como data civil.
 *
 * @throws RangeError se o texto nao estiver no formato ou o dia nao existir
 * (ex.: `2026-02-30`). A mensagem nunca repete o texto recebido.
 */
export function lerDataCivil(texto: string): DataCivil {
  const partes = PADRAO_DATA.exec(texto);
  if (partes === null) {
    throw new RangeError("data deve estar no formato AAAA-MM-DD");
  }
  const ano = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes(ano, mes)) {
    throw new RangeError("data inexistente no calendario");
  }
  return { ano, mes, dia };
}

/**
 * Garante que `{ano, mes, dia}` e um dia real do calendario (ano 1..9999, mes 1..12,
 * dia dentro do mes, considerando bissexto).
 *
 * @throws RangeError caso contrario.
 */
export function validarDataCivil(data: DataCivil): DataCivil {
  const { ano, mes, dia } = data;
  if (!Number.isInteger(ano) || ano < 1 || ano > 9999) {
    throw new RangeError("ano deve ser inteiro entre 1 e 9999");
  }
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new RangeError("mes deve estar entre 1 e 12");
  }
  if (!Number.isInteger(dia) || dia < 1 || dia > diasNoMes(ano, mes)) {
    throw new RangeError("data inexistente no calendario");
  }
  return data;
}

/** Versao sem excecao: `null` quando o texto nao e uma data civil valida. */
export function tentarLerDataCivil(texto: string): DataCivil | null {
  try {
    return lerDataCivil(texto);
  } catch {
    return null;
  }
}

function doisDigitos(n: number): string {
  return n.toString().padStart(2, "0");
}

/** `{2026, 11, 1}` ou `"2026-11-01"` -> `"01/11/2026"`. */
export function formatarDataCivil(data: DataCivil | string): string {
  const d = typeof data === "string" ? lerDataCivil(data) : validarDataCivil(data);
  return `${doisDigitos(d.dia)}/${doisDigitos(d.mes)}/${d.ano.toString().padStart(4, "0")}`;
}

/** `{ano, mes, dia}` -> `"AAAA-MM-DD"` (formato da API). */
export function dataCivilParaIso(data: DataCivil): string {
  validarDataCivil(data);
  return `${data.ano.toString().padStart(4, "0")}-${doisDigitos(data.mes)}-${doisDigitos(data.dia)}`;
}

/** Nome do mes em pt-BR (minusculo): `11` -> `"novembro"`. */
export function nomeMes(mes: number): NomeMes {
  const nome = NOMES_MESES[mes - 1];
  if (!Number.isInteger(mes) || nome === undefined) {
    throw new RangeError("mes deve estar entre 1 e 12");
  }
  return nome;
}

/** Compara duas datas civis (negativo se `a` vem antes de `b`). */
export function compararDatasCivis(a: DataCivil, b: DataCivil): number {
  return a.ano - b.ano || a.mes - b.mes || a.dia - b.dia;
}
