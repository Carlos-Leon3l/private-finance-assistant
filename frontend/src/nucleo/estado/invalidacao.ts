/**
 * Regras de invalidacao como dados puros: depois de cada mutacao, quais raizes de cache
 * ficam velhas. A ui so aplica (ex.: `queryClient.invalidateQueries`).
 */
import { chaveRaiz, type Raiz } from "./chaves";

export type Mutacao =
  | "corrigir_transacao"
  | "importar"
  | "desfazer_importacao"
  | "criar_categoria"
  | "atualizar_categoria"
  | "excluir_categoria"
  | "atualizar_regra"
  | "excluir_regra"
  | "definir_orcamento"
  | "remover_orcamento"
  | "reprocessar";

const APOS_IMPORTACAO: readonly Raiz[] = [
  "resumo",
  "analise",
  "meses",
  "transacoes",
  "importacoes",
  "tarefas",
  "contas",
  "saude",
];

const APOS_CATEGORIA_OU_REGRA: readonly Raiz[] = [
  "categorias",
  "regras",
  "resumo",
  "analise",
  "meses",
  "transacoes",
];

/** Eventos que nao sao mutacoes do usuario, mas tambem deixam o cache velho. */
export type Evento =
  /** A fila de classificacao esvaziou (havia tarefa pendente/processando e nao ha mais). */
  "fila_concluida";

export type Gatilho = Mutacao | Evento;

export const INVALIDACOES: Readonly<Record<Gatilho, readonly Raiz[]>> = {
  // A classificacao em segundo plano mudou categorias/estados das transacoes.
  fila_concluida: ["transacoes", "resumo", "analise", "meses", "tarefas", "saude"],
  // A correcao pode criar regra e reaplicar em outras transacoes.
  corrigir_transacao: ["resumo", "analise", "meses", "transacoes", "regras"],
  importar: APOS_IMPORTACAO,
  desfazer_importacao: APOS_IMPORTACAO,
  criar_categoria: APOS_CATEGORIA_OU_REGRA,
  atualizar_categoria: APOS_CATEGORIA_OU_REGRA,
  // O banco remove as metas da categoria excluida (CASCADE).
  excluir_categoria: [...APOS_CATEGORIA_OU_REGRA, "orcamentos"],
  atualizar_regra: APOS_CATEGORIA_OU_REGRA,
  excluir_regra: APOS_CATEGORIA_OU_REGRA,
  // Meta mensal: a lista de metas e as metas/insights do /analise mudam.
  definir_orcamento: ["orcamentos", "analise"],
  remover_orcamento: ["orcamentos", "analise"],
  // Reprocessar enfileira tarefas e devolve transacoes para a fila.
  reprocessar: ["tarefas", "saude", "transacoes", "resumo", "analise", "meses"],
};

/** Chaves-prefixo a invalidar apos `gatilho` (mutacao ou evento). */
export function chavesInvalidadas(gatilho: Gatilho): ReadonlyArray<readonly [Raiz]> {
  return INVALIDACOES[gatilho].map(chaveRaiz);
}

/**
 * Transicao (nao estado): so `true -> false` dispara `fila_concluida`. `undefined` (sem
 * leitura anterior, ex.: primeira carga) nunca dispara.
 */
export function filaConcluiu(antes: boolean | undefined, agora: boolean): boolean {
  return antes === true && !agora;
}
