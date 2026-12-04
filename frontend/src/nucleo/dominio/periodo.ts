/**
 * Validacao de periodo (intervalo de datas civis) escolhido no calendario do painel.
 * So aritmetica de inteiros sobre datas civis (RNF-05); sem `Date`, sem fuso.
 */
import { compararDatasCivis, type DataCivil, formatarDataCivil, tentarLerDataCivil } from "./datas";

/** 24 meses (2 anos de 365 dias + 1 bissexto) = limite de dias de um periodo. */
export const MAX_DIAS_PERIODO = 731;

export interface LimitesPeriodo {
  /** Primeira data com extrato (`AAAA-MM-DD`). */
  readonly min?: string;
  /** Ultima data com extrato (`AAAA-MM-DD`). */
  readonly max?: string;
  /** Padrao: `MAX_DIAS_PERIODO`. */
  readonly maxDias?: number;
}

/** Dias corridos desde 0000-03-01 (algoritmo de calendario civil; so inteiros). */
function numeroDoDia({ ano, mes, dia }: DataCivil): number {
  const a = mes <= 2 ? ano - 1 : ano;
  const era = Math.floor(a / 400);
  const anoDaEra = a - era * 400;
  const diaDoAno = Math.floor((153 * (mes + (mes > 2 ? -3 : 9)) + 2) / 5) + dia - 1;
  const diaDaEra =
    anoDaEra * 365 + Math.floor(anoDaEra / 4) - Math.floor(anoDaEra / 100) + diaDoAno;
  return era * 146_097 + diaDaEra;
}

/** Dias corridos de `a` ate `b`, contando os dois extremos (mesmo dia = 1). */
export function diasDoPeriodo(a: DataCivil, b: DataCivil): number {
  return numeroDoDia(b) - numeroDoDia(a) + 1;
}

/**
 * Mensagem em portugues quando o periodo e invalido; `null` quando vale.
 * Ordem: datas faltando, fim antes do inicio, mais de 24 meses, fora de `min`/`max`.
 */
export function validarPeriodo(
  de: string,
  ate: string,
  limites: LimitesPeriodo = {},
): string | null {
  const inicio = tentarLerDataCivil(de);
  const fim = tentarLerDataCivil(ate);
  if (inicio === null || fim === null) {
    return "Preencha as duas datas.";
  }
  if (compararDatasCivis(inicio, fim) > 0) {
    return "A data final é anterior à inicial.";
  }
  if (diasDoPeriodo(inicio, fim) > (limites.maxDias ?? MAX_DIAS_PERIODO)) {
    return "Escolha no máximo 24 meses.";
  }
  const minimo = limites.min === undefined ? null : tentarLerDataCivil(limites.min);
  const maximo = limites.max === undefined ? null : tentarLerDataCivil(limites.max);
  if (
    (minimo !== null && compararDatasCivis(inicio, minimo) < 0) ||
    (maximo !== null && compararDatasCivis(fim, maximo) > 0)
  ) {
    if (minimo !== null && maximo !== null) {
      return `Há extratos de ${formatarDataCivil(minimo)} a ${formatarDataCivil(maximo)}.`;
    }
    return "Escolha datas dentro do período com extratos.";
  }
  return null;
}
