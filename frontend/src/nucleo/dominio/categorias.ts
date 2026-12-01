/**
 * Regras da tela de Categorias e regras (RF-06), em TypeScript puro.
 *
 * - Agrupar categorias por tipo (saida, entrada, neutra) e ordenar por nome (pt-BR).
 * - Destinos validos para "mover para" ao excluir uma categoria em uso.
 * - Traduzir erros da API (codigo estavel) em mensagens de campo/tela em portugues.
 *
 * Nada aqui usa o `detail` do servidor: so o `codigo` e o `status` (RNF-01).
 */
import type { Categoria, Regra } from "../api/endpoints";

export type TipoCategoria = Categoria["tipo"];
export type SinalRegra = Regra["sinal"];

/** Ordem fixa dos grupos na tela. */
export const TIPOS_CATEGORIA: readonly TipoCategoria[] = ["saida", "entrada", "neutra"];

export const ROTULOS_TIPO: Readonly<Record<TipoCategoria, string>> = {
  saida: "Saídas",
  entrada: "Entradas",
  neutra: "Neutras",
};

/** Rotulo no singular (formularios e seletores). */
export const ROTULOS_TIPO_SINGULAR: Readonly<Record<TipoCategoria, string>> = {
  saida: "Saída",
  entrada: "Entrada",
  neutra: "Neutra",
};

export const DESCRICOES_TIPO: Readonly<Record<TipoCategoria, string>> = {
  saida: "Para onde o dinheiro vai: contam nos gastos do mês.",
  entrada: "O que chega na conta: salário, reembolsos, rendimentos.",
  neutra: "Movimentações entre contas suas: não contam como gasto nem como renda.",
};

/** Mesmo limite do backend (`TAMANHO_MAXIMO_NOME_CATEGORIA`). */
export const TAMANHO_MAXIMO_NOME = 60;

export const EXPLICACAO_PROTEGIDA =
  "Categoria protegida: recebe o que nenhuma outra categoria cobre, por isso não pode ser renomeada, desativada nem excluída.";

export function ehTipoCategoria(valor: string): valor is TipoCategoria {
  return (TIPOS_CATEGORIA as readonly string[]).includes(valor);
}

const COMPARADOR = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

/** Ativas primeiro; depois por nome (sem diferenciar maiusculas/acentos); empate por id. */
export function compararCategorias(a: Categoria, b: Categoria): number {
  if (a.ativa !== b.ativa) {
    return a.ativa ? -1 : 1;
  }
  return COMPARADOR.compare(a.nome, b.nome) || a.id - b.id;
}

export interface GrupoCategorias {
  readonly tipo: TipoCategoria;
  readonly rotulo: string;
  readonly descricao: string;
  readonly itens: readonly Categoria[];
}

/** Sempre os 3 grupos, na ordem fixa (um grupo pode vir vazio). */
export function agruparPorTipo(categorias: readonly Categoria[]): GrupoCategorias[] {
  return TIPOS_CATEGORIA.map((tipo) => ({
    tipo,
    rotulo: ROTULOS_TIPO[tipo],
    descricao: DESCRICOES_TIPO[tipo],
    itens: categorias.filter((c) => c.tipo === tipo).sort(compararCategorias),
  }));
}

/** Estado "so padrao" da tela: nenhuma categoria criada pelo usuario ainda. */
export function soCategoriasPadrao(categorias: readonly Categoria[]): boolean {
  return categorias.every((c) => c.padrao);
}

export interface PermissoesCategoria {
  readonly renomear: boolean;
  readonly alternarAtiva: boolean;
  readonly excluir: boolean;
  /** Por que as acoes estao bloqueadas (texto acessivel), quando estiverem. */
  readonly motivo?: string;
}

/** Protegida: nada de renomear, desativar ou excluir (o backend recusa as duas ultimas). */
export function permissoesCategoria(categoria: Pick<Categoria, "protegida">): PermissoesCategoria {
  if (categoria.protegida) {
    return { renomear: false, alternarAtiva: false, excluir: false, motivo: EXPLICACAO_PROTEGIDA };
  }
  return { renomear: true, alternarAtiva: true, excluir: true };
}

export interface DestinosExclusao {
  /** Categorias que podem receber as transacoes (ativas, diferentes da origem). */
  readonly opcoes: readonly Categoria[];
  /** `false` quando nao ha nenhuma do mesmo tipo e a lista caiu para os outros tipos. */
  readonly mesmoTipo: boolean;
}

/**
 * Destinos para `mover_para`: o backend exige categoria ATIVA e DIFERENTE da origem.
 * Compativel = mesmo tipo (saida continua saida). Se nao houver nenhuma do mesmo tipo,
 * oferece as ativas dos outros tipos e avisa (`mesmoTipo: false`).
 */
export function destinosParaExclusao(
  categorias: readonly Categoria[],
  origem: Pick<Categoria, "id" | "tipo">,
): DestinosExclusao {
  const validas = categorias.filter((c) => c.ativa && c.id !== origem.id);
  const doMesmoTipo = validas.filter((c) => c.tipo === origem.tipo).sort(compararCategorias);
  if (doMesmoTipo.length > 0 || validas.length === 0) {
    return { opcoes: doMesmoTipo, mesmoTipo: true };
  }
  const outras = [...validas].sort(
    (a, b) =>
      TIPOS_CATEGORIA.indexOf(a.tipo) - TIPOS_CATEGORIA.indexOf(b.tipo) || compararCategorias(a, b),
  );
  return { opcoes: outras, mesmoTipo: false };
}

/** Rotulo do destino no seletor: com o tipo quando a lista mistura tipos. */
export function rotuloDestino(categoria: Categoria, mesmoTipo: boolean): string {
  return mesmoTipo
    ? categoria.nome
    : `${categoria.nome} (${ROTULOS_TIPO_SINGULAR[categoria.tipo]})`;
}

// ------------------------------------------------------------------- regras

export const ROTULOS_SINAL: Readonly<Record<SinalRegra, string>> = {
  debito: "Saída",
  credito: "Entrada",
};

export interface LinhaRegra {
  readonly regra: Regra;
  /** Nome da categoria, ou um texto claro se ela nao existir mais na lista. */
  readonly nomeCategoria: string;
}

/** Regras com o nome da categoria: ativas primeiro, depois por padrao (pt-BR). */
export function linhasDeRegras(
  regras: readonly Regra[],
  categorias: readonly Categoria[],
): LinhaRegra[] {
  const nomes = new Map(categorias.map((c) => [c.id, c.nome]));
  return [...regras]
    .sort((a, b) => {
      if (a.ativa !== b.ativa) {
        return a.ativa ? -1 : 1;
      }
      return COMPARADOR.compare(a.padrao, b.padrao) || a.id - b.id;
    })
    .map((regra) => ({
      regra,
      nomeCategoria: nomes.get(regra.categoria_id) ?? "Categoria indisponível",
    }));
}

// ------------------------------------------------------------------- erros

/** O minimo de um erro da API usado aqui (casa com `ErroApi`). */
export interface ErroComCodigo {
  readonly status: number;
  readonly codigo: string;
  readonly mensagem: string;
}

export const MENSAGEM_NOME_DUPLICADO =
  "Já existe uma categoria com esse nome (maiúsculas e acentos não contam). Escolha outro nome.";
export const MENSAGEM_NOME_INVALIDO = `Use um nome de 1 a ${TAMANHO_MAXIMO_NOME} caracteres (espaços sozinhos não valem).`;
export const MENSAGEM_DESTINO_OBRIGATORIO =
  "Escolha para qual categoria as transações vão antes de excluir.";
export const MENSAGEM_DESTINO_INVALIDO =
  "Esse destino não serve: escolha outra categoria ativa, diferente da que vai ser excluída.";

/**
 * Erro da API que pertence ao campo "Nome" (criar/renomear): 409 nome duplicado ou 422 de
 * nome invalido. Outros erros (rede, 404, protegida...) vao para a tela, nao para o campo.
 */
export function erroDoCampoNome(erro: ErroComCodigo): string | undefined {
  if (erro.codigo === "nome_duplicado") {
    return MENSAGEM_NOME_DUPLICADO;
  }
  if (
    erro.status === 422 &&
    (erro.codigo === "categoria_invalida" || erro.codigo === "validacao")
  ) {
    return MENSAGEM_NOME_INVALIDO;
  }
  return undefined;
}

/** Erro da API que pertence ao campo "Mover para" (excluir com destino). */
export function erroDoCampoDestino(erro: ErroComCodigo): string | undefined {
  if (
    erro.status === 422 &&
    (erro.codigo === "categoria_invalida" || erro.codigo === "validacao")
  ) {
    return MENSAGEM_DESTINO_INVALIDO;
  }
  return undefined;
}

/** A exclusao precisa de destino: abrir o seletor de "mover para". */
export function pedeDestino(erro: ErroComCodigo): boolean {
  return erro.status === 409 && erro.codigo === "categoria_em_uso";
}

const MENSAGENS_TELA: Readonly<Record<string, string>> = {
  nome_duplicado: MENSAGEM_NOME_DUPLICADO,
  categoria_protegida: "Essa categoria é protegida: não pode ser desativada nem excluída.",
  categoria_em_uso:
    "Essa categoria ainda tem transações. Escolha para onde movê-las antes de excluir.",
  regra_duplicada: "Já existe uma regra igual a essa.",
  nao_encontrado: "Esse item não existe mais (pode ter sido removido). A lista foi atualizada.",
};

/** Mensagem em portugues para mostrar na tela (toast/aviso) depois de uma acao falhar. */
export function mensagemDeErro(erro: ErroComCodigo): string {
  return MENSAGENS_TELA[erro.codigo] ?? erro.mensagem;
}
