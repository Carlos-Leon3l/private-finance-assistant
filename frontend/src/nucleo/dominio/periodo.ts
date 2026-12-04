/**
 * Validacao de periodo (intervalo de datas civis) escolhido no calendario do painel.
 * So aritmetica de inteiros sobre datas civis (RNF-05); sem `Date`, sem fuso.
 */
import { montarConsulta } from "../api/endpoints";
import {
  compararDatasCivis,
  type DataCivil,
  diasNoMes,
  formatarDataCivil,
  tentarLerDataCivil,
} from "./datas";
import { ehMesValido, escolherMes, indiceMes, lerMes, mesDoIndice, rotuloMes } from "./meses";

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

// ---------------------------------------------------------------------------------------
// Estado do Painel na URL (`?mes` | `?de&ate`, `?categoria`, `?foco`). So texto e inteiros.
// ---------------------------------------------------------------------------------------

/** Janela maxima da evolucao no modo mes (meses de calendario terminando no mes). */
const MESES_DA_EVOLUCAO = 12;

export type PeriodoPainel =
  /** Um mes (comportamento original); `de`/`ate` = primeiro e ultimo dia do mes. */
  | { readonly modo: "mes"; readonly mes: string; readonly de: string; readonly ate: string }
  /** Intervalo livre escolhido no calendario. */
  | { readonly modo: "intervalo"; readonly de: string; readonly ate: string };

/** Parametros crus da URL do Painel (ainda nao validados). */
export interface PedidoPainel {
  readonly mes: string | null;
  readonly de: string | null;
  readonly ate: string | null;
  readonly categoria: string | null;
  readonly foco: string | null;
}

export function lerPedidoPainel(parametros: { get(nome: string): string | null }): PedidoPainel {
  return {
    mes: parametros.get("mes"),
    de: parametros.get("de"),
    ate: parametros.get("ate"),
    categoria: parametros.get("categoria"),
    foco: parametros.get("foco"),
  };
}

export interface FiltrosPainel {
  readonly categoria: number | null;
  readonly foco: string | null;
}

/** URL do Painel (sem o `?`): `mes` OU `de`/`ate`, mais `categoria` e `foco` quando houver. */
export function serializarPainel(periodo: PeriodoPainel, filtros: FiltrosPainel): URLSearchParams {
  const busca = new URLSearchParams();
  if (periodo.modo === "mes") {
    busca.set("mes", periodo.mes);
  } else {
    busca.set("de", periodo.de);
    busca.set("ate", periodo.ate);
  }
  if (filtros.categoria !== null) {
    busca.set("categoria", String(filtros.categoria));
  }
  if (filtros.foco !== null) {
    busca.set("foco", filtros.foco);
  }
  return busca;
}

function ultimoDia(mes: string): string {
  const m = lerMes(mes);
  if (m === null) {
    throw new RangeError("mes deve estar no formato AAAA-MM");
  }
  return `${mes}-${diasNoMes(m.ano, m.mes).toString().padStart(2, "0")}`;
}

/** Periodo de um mes inteiro (`de`/`ate` = dias 1 e ultimo). */
export function periodoDoMesInteiro(mes: string): PeriodoPainel {
  return { modo: "mes", mes, de: `${mes}-01`, ate: ultimoDia(mes) };
}

/**
 * Janela da evolucao no modo mes: ate 12 meses terminando em `mes`, sem comecar antes do
 * mes mais antigo importado (`primeiroMes`). Um unico pedido a `/analise`.
 */
export function janelaDaEvolucao(
  mes: string,
  primeiroMes: string,
): { readonly de: string; readonly ate: string } {
  const fim = lerMes(mes);
  const piso = lerMes(primeiroMes);
  if (fim === null || piso === null) {
    throw new RangeError("mes deve estar no formato AAAA-MM");
  }
  const inicio = Math.max(indiceMes(fim) - (MESES_DA_EVOLUCAO - 1), indiceMes(piso));
  return { de: `${mesDoIndice(Math.min(inicio, indiceMes(fim)))}-01`, ate: ultimoDia(mes) };
}

export interface MesComDatas {
  readonly mes: string;
  readonly primeira_data: string;
  readonly ultima_data: string;
}

/** Primeira e ultima data com extrato (limites do calendario); `null` sem nenhum mes. */
export function limitesDoHistorico(
  meses: readonly MesComDatas[],
): { readonly min: string; readonly max: string } | null {
  let min: string | null = null;
  let max: string | null = null;
  for (const m of meses) {
    if (min === null || m.primeira_data < min) {
      min = m.primeira_data;
    }
    if (max === null || m.ultima_data > max) {
      max = m.ultima_data;
    }
  }
  return min === null || max === null ? null : { min, max };
}

export interface AtalhoDePeriodo {
  readonly rotulo: string;
  readonly de: string;
  readonly ate: string;
}

/**
 * Atalhos do calendario, ancorados na ultima data com extrato (o app nao le o relogio) e
 * limitados ao historico: o inicio nunca fica antes de `min`; atalho sem nenhum extrato some.
 */
export function atalhosDePeriodo(min: string, max: string): AtalhoDePeriodo[] {
  const fim = lerMes(max.slice(0, 7));
  if (fim === null) {
    return [];
  }
  const ano = fim.ano;
  const noAno = (a: number) => `${a.toString().padStart(4, "0")}`;
  const brutos: AtalhoDePeriodo[] = [
    { rotulo: "Este ano", de: `${noAno(ano)}-01-01`, ate: max },
    { rotulo: "Ano passado", de: `${noAno(ano - 1)}-01-01`, ate: `${noAno(ano - 1)}-12-31` },
    ...[3, 6, 12].map((n) => ({
      rotulo: `Últimos ${n} meses`,
      de: `${mesDoIndice(indiceMes(fim) - (n - 1))}-01`,
      ate: max,
    })),
  ];
  const saida: AtalhoDePeriodo[] = [];
  for (const a of brutos) {
    const de = a.de < min ? min : a.de;
    const ate = a.ate > max ? max : a.ate;
    if (de <= ate) {
      saida.push({ rotulo: a.rotulo, de, ate });
    }
  }
  return saida;
}

export interface PeriodoResolvido {
  readonly periodo: PeriodoPainel;
  /** Texto para o `Aviso` quando o endereco pedia algo invalido/fora do historico. */
  readonly aviso: string | null;
}

/**
 * Periodo a mostrar. `?de&ate` (valido e dentro do historico) vence `?mes`; `?mes` valido e
 * com movimento vale; qualquer outra coisa cai no mes mais recente COM aviso (padrao
 * `pedidoIgnorado`). `null` so quando nao ha nenhum mes importado.
 */
export function resolverPeriodo(
  pedido: PedidoPainel,
  meses: readonly (MesComDatas & { readonly mes: string })[],
): PeriodoResolvido | null {
  const padrao = escolherMes(meses, null);
  const limites = limitesDoHistorico(meses);
  if (padrao === undefined || limites === null) {
    return null;
  }
  const noPadrao = (aviso: string | null): PeriodoResolvido => ({
    periodo: periodoDoMesInteiro(padrao),
    aviso,
  });

  if (pedido.de !== null || pedido.ate !== null) {
    const mensagem = validarPeriodo(pedido.de ?? "", pedido.ate ?? "", limites);
    if (mensagem === null && pedido.de !== null && pedido.ate !== null) {
      return { periodo: { modo: "intervalo", de: pedido.de, ate: pedido.ate }, aviso: null };
    }
    return noPadrao(
      `O período pedido no endereço não é válido (${mensagem ?? "datas incompletas"}); mostrando ${rotuloMes(padrao)}.`,
    );
  }

  const mes = escolherMes(meses, pedido.mes);
  if (mes === undefined) {
    return null;
  }
  const ignorado = pedido.mes !== null && pedido.mes !== mes;
  return {
    periodo: periodoDoMesInteiro(mes),
    aviso: ignorado
      ? `${
          ehMesValido(pedido.mes)
            ? "Não há movimentos importados no mês pedido no endereço;"
            : "O mês pedido no endereço não é válido;"
        } mostrando ${rotuloMes(mes)}.`
      : null,
  };
}

export interface ContextoFiltros {
  /** Ids de categorias de SAIDA conhecidas (do `/analise` e da lista de categorias). */
  readonly categorias: ReadonlySet<number>;
  /** Ids conhecidos que NAO sao de saida (entrada/neutra): o aviso diz o motivo. */
  readonly naoSaida?: ReadonlySet<number>;
  /** Meses do periodo (`meses[]` do `/analise`) que podem ser o foco. */
  readonly mesesDoPeriodo: ReadonlySet<string>;
}

export interface FiltrosResolvidos extends FiltrosPainel {
  readonly avisos: readonly string[];
}

/**
 * `?categoria` e `?foco` validos contra o periodo; os invalidos caem em `null` com um aviso
 * por parametro. `?foco` so existe no modo intervalo (no modo mes o mes ja e o periodo).
 */
export function resolverFiltros(
  pedido: Pick<PedidoPainel, "categoria" | "foco">,
  periodo: PeriodoPainel,
  contexto: ContextoFiltros,
): FiltrosResolvidos {
  const avisos: string[] = [];
  let categoria: number | null = null;
  if (pedido.categoria !== null) {
    const id = /^[1-9]\d{0,9}$/.test(pedido.categoria) ? Number(pedido.categoria) : null;
    if (id !== null && contexto.categorias.has(id)) {
      categoria = id;
    } else if (id !== null && contexto.naoSaida?.has(id) === true) {
      avisos.push("A categoria pedida no endereço não é uma categoria de saída; ela foi ignorada.");
    } else {
      avisos.push("A categoria pedida no endereço não existe; ela foi ignorada.");
    }
  }
  let foco: string | null = null;
  if (pedido.foco !== null) {
    if (
      periodo.modo === "intervalo" &&
      ehMesValido(pedido.foco) &&
      contexto.mesesDoPeriodo.has(pedido.foco)
    ) {
      foco = pedido.foco;
    } else {
      avisos.push("O mês pedido no endereço está fora do período; ele foi ignorado.");
    }
  }
  return { categoria, foco, avisos };
}

/**
 * Atalho "Ver N transacoes": mesmo periodo (ou o mes em foco, cortado pelo intervalo) e a
 * categoria, como a tela Transacoes entende (`mes` OU `de`/`ate`, `categoria_id`).
 */
export function caminhoTransacoesDoPainel(
  periodo: PeriodoPainel,
  filtros: FiltrosPainel,
  extra: { readonly estado?: "pendente_revisao"; readonly duplicatas?: boolean } = {},
): string {
  let consulta: { mes?: string; de?: string; ate?: string };
  if (periodo.modo === "mes") {
    consulta = { mes: periodo.mes };
  } else if (filtros.foco !== null) {
    // Datas ISO: a ordem do texto e a ordem do calendario.
    let de = `${filtros.foco}-01`;
    let ate = ultimoDia(filtros.foco);
    if (de < periodo.de) {
      de = periodo.de;
    }
    if (ate > periodo.ate) {
      ate = periodo.ate;
    }
    consulta = { de, ate };
  } else {
    consulta = { de: periodo.de, ate: periodo.ate };
  }
  return `/transacoes${montarConsulta({
    ...consulta,
    categoria_id: filtros.categoria,
    estado: extra.estado,
    duplicatas: extra.duplicatas === true ? 1 : undefined,
  })}`;
}
