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
  | "reprocessar"
  | "atualizar_mercado"
  | "criar_ativo"
  | "atualizar_ativo"
  | "remover_ativo"
  | "criar_fonte"
  | "atualizar_fonte"
  | "remover_fonte"
  | "criar_convite"
  | "revogar_convite"
  | "alterar_pessoa";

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

/** Mudou a lista de ativos: a lista, os cartoes/variacoes e as series do grafico. */
const APOS_ATIVO: readonly Raiz[] = ["ativos", "mercado", "seriemercado"];
/**
 * Mudou a lista de fontes: as fontes, as manchetes (remover apaga as manchetes dela) e o
 * resumo do dia (que cita manchetes).
 */
const APOS_FONTE: readonly Raiz[] = ["fontesnoticias", "noticias", "briefing"];

/** Eventos que nao sao mutacoes do usuario, mas tambem deixam o cache velho. */
export type Evento =
  /** A fila de classificacao esvaziou (havia tarefa pendente/processando e nao ha mais). */
  | "fila_concluida"
  /** A coleta de mercado terminou (com sucesso ou falha): cotacoes e manchetes novas. */
  | "coleta_concluida";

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
  coleta_concluida: ["mercado", "seriemercado", "noticias", "briefing", "ativos", "tarefas"],
  // Pedir a coleta so enfileira: a fila e a saude mudam (as cotacoes, so ao concluir).
  atualizar_mercado: ["tarefas", "saude"],
  criar_ativo: APOS_ATIVO,
  atualizar_ativo: APOS_ATIVO,
  remover_ativo: APOS_ATIVO,
  criar_fonte: APOS_FONTE,
  atualizar_fonte: APOS_FONTE,
  remover_fonte: APOS_FONTE,
  criar_convite: ["convites"],
  revogar_convite: ["convites"],
  // Papel/estado mudou; se foi a propria pessoa, o `/eu` tambem (rebaixar-se tira o acesso).
  alterar_pessoa: ["pessoas", "eu"],
};

/** Chaves-prefixo a invalidar apos `gatilho` (mutacao ou evento). */
export function chavesInvalidadas(gatilho: Gatilho): ReadonlyArray<readonly [Raiz]> {
  return INVALIDACOES[gatilho].map(chaveRaiz);
}

/**
 * Raizes que so existem para quem administra. Quando a propria pessoa deixa de ser admin
 * (rebaixou-se ou recebeu 403 `so_admin`), a ui REMOVE essas entradas do cache: invalidar
 * refaria a consulta (agora 403) e a lista antiga continuaria guardada na memoria.
 */
export const RAIZES_SO_ADMIN: readonly Raiz[] = ["pessoas", "convites"];

/** Chaves-prefixo a remover do cache quando a pessoa perde o papel de admin. */
export function chavesSoAdmin(): ReadonlyArray<readonly [Raiz]> {
  return RAIZES_SO_ADMIN.map(chaveRaiz);
}

/**
 * Transicao (nao estado): so `true -> false` dispara `fila_concluida`. `undefined` (sem
 * leitura anterior, ex.: primeira carga) nunca dispara.
 */
export function filaConcluiu(antes: boolean | undefined, agora: boolean): boolean {
  return antes === true && !agora;
}
