/**
 * Regras da tela de Transacoes (RF-04), em TypeScript puro.
 *
 * - Filtros <-> URL (`?mes=&categoria=&estado=&busca=`): valores invalidos sao IGNORADOS
 *   (nunca lancam), para um link velho ou editado a mao nunca quebrar a tela.
 * - Rotulos de estado/origem/valor e a mensagem da correcao (`CorrecaoDto`).
 */
import type { Correcao, FiltrosTransacoes, Mes, Transacao } from "../api/endpoints";
import type { components } from "../api/schema";
import { nomeMes } from "./datas";
import { formatarCentavos } from "./dinheiro";

export type EstadoTransacao = components["schemas"]["Estado"];
export type OrigemCategoria = components["schemas"]["Origem"];

/** Ordem de exibicao no filtro: primeiro o que pede acao. */
export const ESTADOS_TRANSACAO: readonly EstadoTransacao[] = [
  "pendente_revisao",
  "sem_categoria",
  "na_fila",
  "classificada",
];

/**
 * Atalho "Revisar pendentes" (vindo do Painel). A API aceita UM estado por vez; usamos
 * `pendente_revisao`: e o unico que so anda com a decisao do usuario (`sem_categoria`
 * volta sozinho para a fila da IA).
 */
export const ESTADO_REVISAR: EstadoTransacao = "pendente_revisao";

/** Rotulos do filtro de estado (plural: descrevem um conjunto). */
export const ROTULOS_ESTADO: Readonly<Record<EstadoTransacao, string>> = {
  pendente_revisao: "Para revisar",
  sem_categoria: "Sem categoria",
  na_fila: "Na fila da IA",
  classificada: "Classificadas",
};

/** Mesmo limite do backend (`TAMANHO_MAXIMO_BUSCA`). */
export const TAMANHO_MAXIMO_BUSCA = 100;

/** Espera antes de levar a busca digitada para a URL/consulta. */
export const ATRASO_BUSCA_MS = 350;

export interface FiltrosTela {
  readonly mes?: string;
  readonly categoria?: number;
  readonly estado?: EstadoTransacao;
  readonly duplicatas?: true;
  readonly busca?: string;
}

/** Leitura minima de parametros de URL (`URLSearchParams` serve). */
export interface LeitorParametros {
  get(nome: string): string | null;
}

const PADRAO_MES = /^(\d{4})-(0[1-9]|1[0-2])$/;
const PADRAO_ID = /^[1-9]\d{0,15}$/;

/** `"2026-11"` valido (ano 0001-9999). */
export function ehMes(valor: string): boolean {
  return PADRAO_MES.test(valor) && valor.slice(0, 4) !== "0000";
}

export function ehEstadoTransacao(valor: string): valor is EstadoTransacao {
  return (ESTADOS_TRANSACAO as readonly string[]).includes(valor);
}

export function lerDuplicatas(valor: string | null): true | undefined {
  return valor === "1" || valor === "true" ? true : undefined;
}

/** Id positivo seguro, so digitos (sem `1e3`, `0x10`, `+1`, espacos). */
export function lerIdCategoria(valor: string | null): number | undefined {
  if (valor === null || !PADRAO_ID.test(valor)) {
    return undefined;
  }
  const n = Number(valor);
  return Number.isSafeInteger(n) ? n : undefined;
}

/** Busca aparada e limitada ao tamanho aceito pela API; vazia = sem busca. */
export function normalizarBusca(valor: string | null | undefined): string | undefined {
  if (valor === null || valor === undefined) {
    return undefined;
  }
  const aparada = valor.trim().slice(0, TAMANHO_MAXIMO_BUSCA).trim();
  return aparada === "" ? undefined : aparada;
}

/** URL -> filtros validos. Nunca lanca. */
export function lerFiltrosDaUrl(parametros: LeitorParametros): FiltrosTela {
  const mes = parametros.get("mes");
  const estado = parametros.get("estado");
  const categoria = lerIdCategoria(parametros.get("categoria"));
  const duplicatas = lerDuplicatas(parametros.get("duplicatas"));
  const busca = normalizarBusca(parametros.get("busca"));
  return {
    ...(mes !== null && ehMes(mes) ? { mes } : {}),
    ...(categoria === undefined ? {} : { categoria }),
    ...(estado !== null && ehEstadoTransacao(estado) ? { estado } : {}),
    ...(duplicatas === undefined ? {} : { duplicatas }),
    ...(busca === undefined ? {} : { busca }),
  };
}

/** Filtros -> `?mes=&categoria=&estado=&duplicatas=&busca=` (ordem fixa; omite o que nao vale). */
export function filtrosParaUrl(filtros: FiltrosTela): URLSearchParams {
  const saida = new URLSearchParams();
  if (filtros.mes !== undefined && ehMes(filtros.mes)) {
    saida.set("mes", filtros.mes);
  }
  if (filtros.categoria !== undefined && lerIdCategoria(String(filtros.categoria)) !== undefined) {
    saida.set("categoria", String(filtros.categoria));
  }
  if (filtros.estado !== undefined && ehEstadoTransacao(filtros.estado)) {
    saida.set("estado", filtros.estado);
  }
  if (filtros.duplicatas === true) {
    saida.set("duplicatas", "1");
  }
  const busca = normalizarBusca(filtros.busca);
  if (busca !== undefined) {
    saida.set("busca", busca);
  }
  return saida;
}

/** Filtros da tela -> filtros da API (`categoria` vira `categoria_id`, `duplicatas` -> `possivel_duplicata`). */
export function filtrosParaConsulta(filtros: FiltrosTela, mes: string): FiltrosTransacoes {
  return {
    mes,
    ...(filtros.categoria === undefined ? {} : { categoria_id: filtros.categoria }),
    ...(filtros.estado === undefined ? {} : { estado: filtros.estado }),
    ...(filtros.duplicatas === true ? { possivel_duplicata: true } : {}),
    ...(filtros.busca === undefined ? {} : { busca: filtros.busca }),
  };
}

/**
 * Junta as paginas do "carregar mais" sem repetir transacao. A paginacao e por offset: se a
 * lista mudar entre uma pagina e outra (IA classificando, nova importacao), a mesma
 * transacao pode vir de novo; vale a 1a ocorrencia (a ordem da tela nao pula).
 */
export function juntarPaginas<T extends { readonly id: number }>(
  paginas: ReadonlyArray<{ readonly itens: readonly T[] }>,
): T[] {
  const porId = new Map<number, T>();
  for (const p of paginas) {
    for (const item of p.itens) {
      if (!porId.has(item.id)) {
        porId.set(item.id, item);
      }
    }
  }
  return [...porId.values()];
}

/** Ha algum filtro alem do mes? (decide entre "Nada neste filtro" e "mes vazio"). */
export function temFiltroAlemDoMes(filtros: FiltrosTela): boolean {
  return (
    filtros.categoria !== undefined ||
    filtros.estado !== undefined ||
    filtros.duplicatas === true ||
    filtros.busca !== undefined
  );
}

/** Mes mais recente com movimento (`quantidade > 0`); `undefined` se nao houver nenhum. */
export function mesPadrao(meses: readonly Pick<Mes, "mes" | "quantidade">[]): string | undefined {
  let maior: string | undefined;
  for (const m of meses) {
    if (m.quantidade > 0 && ehMes(m.mes) && (maior === undefined || m.mes > maior)) {
      maior = m.mes;
    }
  }
  return maior;
}

/** `"2026-11"` -> `"novembro de 2026"`. */
export function rotuloMes(mes: string): string {
  if (!ehMes(mes)) {
    throw new RangeError("mes deve estar no formato AAAA-MM");
  }
  return `${nomeMes(Number(mes.slice(5, 7)))} de ${mes.slice(0, 4)}`;
}

/** `"novembro de 2026"` -> `"Novembro de 2026"` (inicio de frase/titulo). */
export function rotuloMesTitulo(mes: string): string {
  const r = rotuloMes(mes);
  return r.charAt(0).toUpperCase() + r.slice(1);
}

export function plural(n: number, singular: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : varios}`;
}

/** Confianca da IA (0..1) -> percentual inteiro 0..100; fora disso/indefinida -> `null`. */
export function percentualConfianca(confianca: number | null | undefined): number | null {
  if (confianca === null || confianca === undefined || !Number.isFinite(confianca)) {
    return null;
  }
  return Math.min(100, Math.max(0, Math.round(confianca * 100)));
}

export type TomOrigem = "neutro" | "alerta";

export interface DescricaoOrigem {
  /** Texto curto do selo (ex.: "IA · 87%"). */
  readonly rotulo: string;
  /** Texto completo para leitor de tela (ex.: "Classificada pela IA com 87% de confiança"). */
  readonly completo: string;
  readonly tom: TomOrigem;
}

/** De onde veio a categoria (regra / IA com confianca / voce) ou por que ainda nao tem. */
export function descreverOrigem(
  t: Pick<Transacao, "origem" | "confianca" | "estado" | "categoria_id">,
): DescricaoOrigem {
  if (t.categoria_id !== null && t.origem !== null) {
    switch (t.origem) {
      case "regra":
        return { rotulo: "Regra", completo: "Classificada por regra", tom: "neutro" };
      case "usuario":
        return { rotulo: "Você", completo: "Categoria escolhida por você", tom: "neutro" };
      case "ia": {
        const p = percentualConfianca(t.confianca);
        return p === null
          ? { rotulo: "IA", completo: "Classificada pela IA", tom: "neutro" }
          : {
              rotulo: `IA · ${p}%`,
              completo: `Classificada pela IA com ${p}% de confiança`,
              tom: "neutro",
            };
      }
    }
  }
  switch (t.estado) {
    case "na_fila":
      return { rotulo: "Na fila", completo: "Aguardando a IA classificar", tom: "neutro" };
    case "pendente_revisao":
      return { rotulo: "Revisar", completo: "Precisa da sua revisão", tom: "alerta" };
    default:
      return { rotulo: "Sem categoria", completo: "Ainda sem categoria", tom: "alerta" };
  }
}

export type TomValor = "entrada" | "saida" | "neutro";

export interface DescricaoValor {
  readonly tom: TomValor;
  /** Com sinal explicito: `"+R$ 10,00"`, `"−R$ 84,90"` (menos tipografico), `"R$ 0,00"`. */
  readonly texto: string;
  /** Para leitor de tela: `"Entrada de R$ 10,00"`. */
  readonly completo: string;
}

/** O sinal vem do proprio valor (negativo = saida): cor nunca e o unico sinal. */
export function descreverValor(valorCentavos: number): DescricaoValor {
  const absoluto = formatarCentavos(Math.abs(valorCentavos));
  if (valorCentavos > 0) {
    return { tom: "entrada", texto: `+${absoluto}`, completo: `Entrada de ${absoluto}` };
  }
  if (valorCentavos < 0) {
    return { tom: "saida", texto: `−${absoluto}`, completo: `Saída de ${absoluto}` };
  }
  return { tom: "neutro", texto: absoluto, completo: `Valor de ${absoluto}` };
}

/** Motivos conhecidos de regra recusada (`CorrecaoDto.motivo`). */
const MOTIVOS_REGRA: Readonly<Record<string, string>> = {
  generica: "a descrição é genérica demais para valer para outras transações; só esta foi alterada",
};

export function explicarMotivo(motivo: string): string {
  return MOTIVOS_REGRA[motivo] ?? `motivo informado pelo assistente: ${motivo}`;
}

export interface MensagemCorrecao {
  readonly titulo: string;
  readonly detalhe?: string;
  /** `true` quando a regra pedida foi recusada (motivo presente). */
  readonly regraRecusada: boolean;
}

/** `CorrecaoDto` -> "Categoria salva" + o que aconteceu com a regra. */
export function mensagemCorrecao(
  c: Pick<Correcao, "regra_criada" | "reaplicadas" | "motivo">,
): MensagemCorrecao {
  const titulo = "Categoria salva";
  if (c.regra_criada) {
    const n = Math.max(0, Math.trunc(c.reaplicadas));
    return {
      titulo,
      detalhe:
        n === 0
          ? "Regra criada; nenhuma outra transação precisou mudar."
          : `Regra criada, ${plural(n, "transação reaplicada", "transações reaplicadas")}.`,
      regraRecusada: false,
    };
  }
  if (c.motivo !== undefined && c.motivo !== null && c.motivo !== "") {
    return {
      titulo,
      detalhe: `Regra não criada: ${explicarMotivo(c.motivo)}.`,
      regraRecusada: true,
    };
  }
  return { titulo, regraRecusada: false };
}

/** Texto unico (toast). */
export function textoCorrecao(m: MensagemCorrecao): string {
  return m.detalhe === undefined ? `${m.titulo}.` : `${m.titulo}. ${m.detalhe}`;
}
