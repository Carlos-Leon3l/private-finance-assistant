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
  | "reprocessar";

const APOS_IMPORTACAO: readonly Raiz[] = [
  "resumo",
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
  "meses",
  "transacoes",
];

export const INVALIDACOES: Readonly<Record<Mutacao, readonly Raiz[]>> = {
  // A correcao pode criar regra e reaplicar em outras transacoes.
  corrigir_transacao: ["resumo", "meses", "transacoes", "regras"],
  importar: APOS_IMPORTACAO,
  desfazer_importacao: APOS_IMPORTACAO,
  criar_categoria: APOS_CATEGORIA_OU_REGRA,
  atualizar_categoria: APOS_CATEGORIA_OU_REGRA,
  excluir_categoria: APOS_CATEGORIA_OU_REGRA,
  atualizar_regra: APOS_CATEGORIA_OU_REGRA,
  excluir_regra: APOS_CATEGORIA_OU_REGRA,
  // Reprocessar enfileira tarefas e devolve transacoes para a fila.
  reprocessar: ["tarefas", "saude", "transacoes", "resumo", "meses"],
};

/** Chaves-prefixo a invalidar apos `mutacao`. */
export function chavesInvalidadas(mutacao: Mutacao): ReadonlyArray<readonly [Raiz]> {
  return INVALIDACOES[mutacao].map(chaveRaiz);
}
