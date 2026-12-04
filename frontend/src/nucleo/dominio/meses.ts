/**
 * Regras do painel do mes (RF-03), em TypeScript puro.
 *
 * - Mes = texto `"AAAA-MM"` (formato da API). Aritmetica de meses e por indice inteiro
 *   (`ano * 12 + mes - 1`), sem `Date`, entao nao ha desvio de fuso.
 * - Nenhum valor em dinheiro e recalculado aqui: os totais vem prontos da API (`/meses`,
 *   `/resumo`). So se escolhe, ordena e rotula.
 * - Lacuna (mes sem extrato) e `null`, nunca zero nem interpolacao.
 */
import { type ConsultaTransacoes, type Mes, montarConsulta, type Resumo } from "../api/endpoints";
import { type DataCivil, diasNoMes, nomeMes, tentarLerDataCivil } from "./datas";

const PADRAO_MES = /^(\d{4})-(0[1-9]|1[0-2])$/;

export interface MesCivil {
  readonly ano: number;
  /** 1..12 */
  readonly mes: number;
}

/** `"2026-11"` -> `{ano: 2026, mes: 11}`; `null` se nao for um mes valido (ano 0001..9999). */
export function lerMes(texto: string | null | undefined): MesCivil | null {
  if (typeof texto !== "string") {
    return null;
  }
  const partes = PADRAO_MES.exec(texto);
  if (partes === null) {
    return null;
  }
  const ano = Number(partes[1]);
  if (ano < 1) {
    return null;
  }
  return { ano, mes: Number(partes[2]) };
}

export function ehMesValido(texto: string | null | undefined): texto is string {
  return lerMes(texto) !== null;
}

/** Indice continuo do mes (meses consecutivos diferem em 1, inclusive na virada do ano). */
export function indiceMes(m: MesCivil): number {
  return m.ano * 12 + (m.mes - 1);
}

/** Inverso de `indiceMes`, ja no formato da API. */
export function mesDoIndice(indice: number): string {
  const ano = Math.floor(indice / 12);
  const mes = indice - ano * 12 + 1;
  return `${ano.toString().padStart(4, "0")}-${mes.toString().padStart(2, "0")}`;
}

/** Mes civil de uma data (ex.: hoje no fuso do usuario) -> `"AAAA-MM"`. */
export function mesDaData(data: DataCivil): string {
  return mesDoIndice(indiceMes(data));
}

/** Meses validos, sem repetir, do mais recente para o mais antigo. */
export function ordenarMaisRecentes<T extends { readonly mes: string }>(meses: readonly T[]): T[] {
  const vistos = new Set<string>();
  const validos: Array<{ item: T; indice: number }> = [];
  for (const item of meses) {
    const m = lerMes(item.mes);
    if (m === null || vistos.has(item.mes)) {
      continue;
    }
    vistos.add(item.mes);
    validos.push({ item, indice: indiceMes(m) });
  }
  return validos.sort((a, b) => b.indice - a.indice).map((v) => v.item);
}

/**
 * Mes a mostrar: o pedido (ex.: `?mes=` da URL) se for valido E tiver movimento; senao o
 * mais recente com movimento. `undefined` so quando nao ha nenhum mes.
 */
export function escolherMes(
  meses: ReadonlyArray<{ readonly mes: string }>,
  pedido?: string | null,
): string | undefined {
  const ordenados = ordenarMaisRecentes(meses);
  if (ehMesValido(pedido) && ordenados.some((m) => m.mes === pedido)) {
    return pedido;
  }
  return ordenados[0]?.mes;
}

/** `"2026-11"` -> `"novembro de 2026"`. */
export function rotuloMes(texto: string): string {
  const m = lerMes(texto);
  if (m === null) {
    throw new RangeError("mes deve estar no formato AAAA-MM");
  }
  return `${nomeMes(m.mes)} de ${m.ano}`;
}

/** `"2026-11"` -> `"Novembro de 2026"` (inicio de frase, titulo, opcao do seletor). */
export function rotuloMesTitulo(texto: string): string {
  const r = rotuloMes(texto);
  return r.charAt(0).toUpperCase() + r.slice(1);
}

/** `"2026-01"` -> `"jan"`; com `comAno`, `"jan/26"`. */
export function rotuloMesCurto(texto: string, comAno = false): string {
  const m = lerMes(texto);
  if (m === null) {
    throw new RangeError("mes deve estar no formato AAAA-MM");
  }
  const curto = nomeMes(m.mes).slice(0, 3);
  return comAno ? `${curto}/${(m.ano % 100).toString().padStart(2, "0")}` : curto;
}

/** `"2026-01-05"` -> `"5 jan 2026"` (rotulo curto de data; `null` se invalida). */
export function rotuloData(texto: string): string | null {
  const d = tentarLerDataCivil(texto);
  return d === null ? null : `${d.dia} ${nomeMes(d.mes).slice(0, 3)} ${d.ano}`;
}

function diaMes(d: DataCivil): string {
  return `${d.dia.toString().padStart(2, "0")}/${d.mes.toString().padStart(2, "0")}`;
}

export interface PeriodoMes {
  /** Movimento so em parte do mes (comeca depois do dia 1 ou acaba antes do ultimo dia). */
  readonly parcial: boolean;
  /** `"movimentos de 15/10 a 31/10"`; `null` se as datas vierem invalidas. */
  readonly texto: string | null;
}

/** Periodo real com movimento, a partir de `primeira_data`/`ultima_data` de `/meses`. */
export function periodoDoMes(m: Pick<Mes, "mes" | "primeira_data" | "ultima_data">): PeriodoMes {
  const civil = lerMes(m.mes);
  const primeira = tentarLerDataCivil(m.primeira_data);
  const ultima = tentarLerDataCivil(m.ultima_data);
  if (civil === null || primeira === null || ultima === null) {
    return { parcial: false, texto: null };
  }
  const parcial = primeira.dia > 1 || ultima.dia < diasNoMes(civil.ano, civil.mes);
  return { parcial, texto: `movimentos de ${diaMes(primeira)} a ${diaMes(ultima)}` };
}

export interface SituacaoMes {
  /** E o mes do calendario de hoje (os totais ainda mudam). */
  readonly emAndamento: boolean;
  /** Mes mais antigo importado (pode estar incompleto). */
  readonly inicioHistorico: boolean;
  /** Mes mais recente importado (pode estar incompleto). */
  readonly fimHistorico: boolean;
  readonly periodo: PeriodoMes;
}

/** Como sinalizar o mes escolhido. `hoje` vem de fora (o nucleo nao le o relogio). */
export function situacaoDoMes(meses: readonly Mes[], mes: string, hoje: DataCivil): SituacaoMes {
  const ordenados = ordenarMaisRecentes(meses);
  const atual = ordenados.find((m) => m.mes === mes);
  return {
    emAndamento: mesDaData(hoje) === mes,
    inicioHistorico: ordenados.length > 0 && ordenados[ordenados.length - 1]?.mes === mes,
    fimHistorico: ordenados[0]?.mes === mes,
    periodo: atual === undefined ? { parcial: false, texto: null } : periodoDoMes(atual),
  };
}

export interface PontoEvolucao {
  /** `"AAAA-MM"` */
  readonly mes: string;
  /** `null` = LACUNA: nao ha extrato desse mes. */
  readonly dados: Mes | null;
}

export const LIMITE_EVOLUCAO = 12;

/**
 * Janela da evolucao, em ordem cronologica: ate `limite` meses de calendario terminando em
 * `referencia`, sem comecar antes do mes mais antigo importado. Todo mes do intervalo
 * aparece; os sem extrato vem com `dados: null` (lacuna explicita). Meses depois da
 * referencia ficam de fora.
 */
export function janelaEvolucao(
  meses: readonly Mes[],
  referencia: string,
  limite: number = LIMITE_EVOLUCAO,
): PontoEvolucao[] {
  if (!Number.isInteger(limite) || limite < 1) {
    throw new RangeError("limite deve ser inteiro positivo");
  }
  const ref = lerMes(referencia);
  if (ref === null) {
    return [];
  }
  const porIndice = new Map<number, Mes>();
  for (const m of ordenarMaisRecentes(meses)) {
    porIndice.set(indiceMes(lerMes(m.mes) as MesCivil), m);
  }
  if (porIndice.size === 0) {
    return [];
  }
  const fim = indiceMes(ref);
  const maisAntigo = Math.min(...porIndice.keys());
  if (maisAntigo > fim) {
    return [];
  }
  const inicio = Math.max(fim - limite + 1, maisAntigo);
  const saida: PontoEvolucao[] = [];
  for (let i = inicio; i <= fim; i++) {
    saida.push({ mes: mesDoIndice(i), dados: porIndice.get(i) ?? null });
  }
  return saida;
}

/** Quantos meses da janela sao lacuna. */
export function contarLacunas(pontos: readonly PontoEvolucao[]): number {
  return pontos.filter((p) => p.dados === null).length;
}

/** A janela cruza mais de um ano (rotulos curtos passam a levar o ano). */
export function cruzaAno(pontos: readonly PontoEvolucao[]): boolean {
  const anos = new Set(pontos.map((p) => p.mes.slice(0, 4)));
  return anos.size > 1;
}

export interface GastoCategoria {
  readonly chave: string;
  readonly rotulo: string;
  readonly centavos: number;
}

/**
 * Gastos do mes (categorias `saida` + saidas sem categoria), maiores primeiro; empate por
 * nome. Valores exatamente como vieram de `/resumo`.
 */
export function gastosPorCategoria(
  resumo: Pick<Resumo, "por_categoria" | "sem_categoria">,
): GastoCategoria[] {
  const itens: GastoCategoria[] = resumo.por_categoria
    .filter((c) => c.tipo === "saida" && (c.total_centavos !== 0 || c.quantidade > 0))
    .map((c) => ({ chave: `c${c.categoria_id}`, rotulo: c.nome, centavos: c.total_centavos }));
  if (resumo.sem_categoria.saidas !== 0) {
    itens.push({
      chave: "sem-categoria",
      rotulo: "Sem categoria",
      centavos: resumo.sem_categoria.saidas,
    });
  }
  // Comparacao (nao subtracao) de centavos: sem risco de estourar o inteiro seguro.
  return itens.sort(
    (a, b) =>
      (a.centavos === b.centavos ? 0 : a.centavos > b.centavos ? -1 : 1) ||
      a.rotulo.localeCompare(b.rotulo, "pt-BR"),
  );
}

/** Mes que so tem movimentacoes neutras (transferencias, aplicacoes): cartoes zerados. */
export function soNeutras(
  resumo: Pick<Resumo, "entradas" | "saidas" | "por_categoria" | "sem_categoria">,
): boolean {
  return (
    resumo.entradas === 0 &&
    resumo.saidas === 0 &&
    resumo.sem_categoria.quantidade === 0 &&
    resumo.por_categoria.some((c) => c.tipo === "neutra" && c.quantidade > 0)
  );
}

/** `plural(1, "transação", "transações")` -> `"1 transação"`. */
export function plural(n: number, singular: string, varios: string): string {
  return `${n} ${n === 1 ? singular : varios}`;
}

/** Atalho para Transacoes filtradas (contrato de URL entre telas). */
export function caminhoTransacoes(filtros: {
  readonly mes?: string;
  readonly estado?: NonNullable<ConsultaTransacoes["estado"]>;
  readonly duplicatas?: boolean;
}): string {
  return `/transacoes${montarConsulta({
    mes: filtros.mes,
    estado: filtros.estado,
    duplicatas: filtros.duplicatas === true ? 1 : undefined,
  })}`;
}

/**
 * Atalho "Revisar pendentes" do aviso de sem categoria: estado `pendente_revisao` (o mesmo
 * da tela Transacoes). O total do aviso tambem conta as que estao na fila da IA, entao o
 * texto nao promete que a lista tera exatamente esse numero.
 */
export function caminhoRevisarPendentes(mes: string): string {
  return caminhoTransacoes({ mes, estado: "pendente_revisao" });
}

/** Atalho "Revisar possíveis duplicatas" do Painel para a lista filtrada do mes. */
export function caminhoPossiveisDuplicatas(mes: string): string {
  return caminhoTransacoes({ mes, duplicatas: true });
}
