/**
 * Chaves de cache estaveis, como dados (arrays simples), sem framework.
 * O primeiro elemento e sempre a "raiz": invalidar `["resumo"]` alcanca todo `["resumo", mes]`.
 */
import type { ConsultaTarefas, FiltrosTransacoes, PeriodoSerie } from "../api/endpoints";

export const RAIZES = [
  "saude",
  "meses",
  "resumo",
  "analise",
  "transacoes",
  "categorias",
  "orcamentos",
  "regras",
  "contas",
  "perfis",
  "importacoes",
  "tarefas",
  "mercado",
  "seriemercado",
  "ativos",
  "fontesnoticias",
  "noticias",
  "briefing",
  "acesso",
  "eu",
  "convites",
  "pessoas",
] as const;

export type Raiz = (typeof RAIZES)[number];

/** Remove `undefined`, `null` e texto vazio e ordena as chaves: filtros iguais, chave igual. */
export function normalizarFiltros<T extends object>(filtros: T): Partial<T> {
  const saida: Record<string, unknown> = {};
  for (const chave of Object.keys(filtros).sort()) {
    const valor = (filtros as Record<string, unknown>)[chave];
    if (valor !== undefined && valor !== null && valor !== "") {
      saida[chave] = valor;
    }
  }
  return saida as Partial<T>;
}

export const chaves = {
  saude: () => ["saude"] as const,
  meses: () => ["meses"] as const,
  resumo: (mes: string) => ["resumo", mes] as const,
  /** Uma entrada por periodo `de`/`ate`: filtros de categoria/mes NAO entram na chave. */
  analise: (de: string, ate: string) => ["analise", de, ate] as const,
  transacoes: (filtros: FiltrosTransacoes = {}) =>
    ["transacoes", normalizarFiltros(filtros)] as const,
  categorias: (incluirInativas = false) =>
    ["categorias", { incluir_inativas: incluirInativas }] as const,
  orcamentos: () => ["orcamentos"] as const,
  regras: () => ["regras"] as const,
  contas: () => ["contas"] as const,
  perfis: () => ["perfis"] as const,
  importacoes: () => ["importacoes"] as const,
  tarefas: (consulta: ConsultaTarefas = {}) => ["tarefas", normalizarFiltros(consulta)] as const,
  mercado: () => ["mercado"] as const,
  serieMercado: (periodo: PeriodoSerie) => ["seriemercado", periodo] as const,
  ativos: () => ["ativos"] as const,
  fontesNoticias: () => ["fontesnoticias"] as const,
  noticias: (limite: number) => ["noticias", limite] as const,
  briefing: () => ["briefing"] as const,
  /** `GET /acesso/estado` (publico). */
  acesso: () => ["acesso"] as const,
  /** Usuario da sessao (`GET /eu`). */
  eu: () => ["eu"] as const,
  /** Convites pendentes (admin). */
  convites: () => ["convites"] as const,
  /** Pessoas da casa (admin, `GET /usuarios`). */
  pessoas: () => ["pessoas"] as const,
} as const;

/** Chave-prefixo de uma raiz (para invalidar todas as variantes). */
export function chaveRaiz(raiz: Raiz): readonly [Raiz] {
  return [raiz];
}
