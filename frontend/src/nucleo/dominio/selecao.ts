/**
 * Projecao do cubo de `/analise` para o Painel. SO SELECIONA linhas, colunas e celulas que o
 * backend ja calculou: nenhuma soma ou subtracao de centavos acontece aqui (RF-01, RNF-05).
 * Quando a combinacao de filtros nao tem celula (ex.: categoria sem gasto naquele mes), o valor
 * e o zero literal "sem lancamentos", nao uma conta.
 *
 * Escopos dos cartoes:
 * - periodo: `totais`.  - mes em foco: a linha `meses[foco]`.
 * - categoria: `categorias[]` (so Saidas; Entradas/Saldo/Investido "nao se aplicam").
 * - categoria + mes em foco: a celula do cubo.
 */
import type {
  Analise,
  CelulaAnalise,
  InsightApi,
  ItemGasto,
  OrcamentoAnalise,
} from "../api/endpoints";

export interface FiltroPainel {
  readonly categoria: number | null;
  /** `AAAA-MM`: so tem efeito no modo intervalo. */
  readonly foco: string | null;
}

export type CartaoSelecionado =
  | { readonly aplica: true; readonly centavos: number }
  | { readonly aplica: false; readonly motivo: string };

export interface InvestidoSelecionado {
  readonly cartao: CartaoSelecionado;
  /** So no escopo do periodo inteiro (a linha do mes traz apenas o liquido). */
  readonly aplicado?: number;
  readonly resgatado?: number;
}

export interface CartoesSelecionados {
  readonly escopo: "periodo" | "mes" | "categoria" | "celula";
  readonly entradas: CartaoSelecionado;
  readonly saidas: CartaoSelecionado;
  readonly saldo: CartaoSelecionado;
  readonly investido: InvestidoSelecionado;
}

export const MOTIVO_CATEGORIA = "Não se aplica ao filtro de categoria";
export const MOTIVO_SEM_INVESTIMENTO = "Sem aplicações ou resgates no período";

const valor = (centavos: number): CartaoSelecionado => ({ aplica: true, centavos });
const naoAplica = (motivo: string): CartaoSelecionado => ({ aplica: false, motivo });

function celulaDe(
  analise: Analise,
  mes: string,
  categoria: number | null,
): CelulaAnalise | undefined {
  return analise.celulas.find(
    (c) => c.mes === mes && c.categoria_id === categoria && c.tipo === "saida",
  );
}

export function selecionarCartoes(analise: Analise, filtro: FiltroPainel): CartoesSelecionados {
  const { categoria, foco } = filtro;
  const linha = foco === null ? undefined : analise.meses.find((m) => m.mes === foco);

  if (categoria !== null) {
    const total =
      foco === null
        ? analise.categorias.find((c) => c.categoria_id === categoria)?.total_centavos
        : celulaDe(analise, foco, categoria)?.total_centavos;
    return {
      escopo: foco === null ? "categoria" : "celula",
      entradas: naoAplica(MOTIVO_CATEGORIA),
      saidas: valor(total ?? 0),
      saldo: naoAplica(MOTIVO_CATEGORIA),
      investido: { cartao: naoAplica(MOTIVO_CATEGORIA) },
    };
  }

  if (linha !== undefined) {
    return {
      escopo: "mes",
      entradas: valor(linha.entradas),
      saidas: valor(linha.saidas),
      saldo: valor(linha.saldo),
      investido: { cartao: valor(linha.investido_liquido) },
    };
  }

  const { totais } = analise;
  const inv = totais.investido;
  const semInvestimento = inv.aplicado === 0 && inv.resgatado === 0 && inv.liquido === 0;
  return {
    escopo: "periodo",
    entradas: valor(totais.entradas),
    saidas: valor(totais.saidas),
    saldo: valor(totais.saldo),
    investido: semInvestimento
      ? { cartao: naoAplica(MOTIVO_SEM_INVESTIMENTO) }
      : { cartao: valor(inv.liquido), aplicado: inv.aplicado, resgatado: inv.resgatado },
  };
}

/** Pontos maximos das sparklines dos cartoes. */
export const PONTOS_SPARKLINE = 12;

export interface SeriesSelecionadas {
  readonly entradas: readonly number[];
  readonly saidas: readonly number[];
  readonly saldo: readonly number[];
  readonly investido: readonly number[];
  /** Gasto mensal da categoria filtrada (vazio sem categoria). */
  readonly categoria: readonly number[];
}

/** Series para os minigraficos: uma coluna de `meses[]` (ou as celulas da categoria). */
export function selecionarSeries(evolucao: Analise, categoria: number | null): SeriesSelecionadas {
  const meses = evolucao.meses.filter((m) => !m.sem_extrato).slice(-PONTOS_SPARKLINE);
  return {
    entradas: meses.map((m) => m.entradas),
    saidas: meses.map((m) => m.saidas),
    saldo: meses.map((m) => m.saldo),
    investido: meses.map((m) => m.investido_liquido),
    categoria:
      categoria === null
        ? []
        : meses.map((m) => celulaDe(evolucao, m.mes, categoria)?.total_centavos ?? 0),
  };
}

export interface PontoEvolucaoSelecionado {
  readonly mes: string;
  readonly semExtrato: boolean;
  readonly parcial: boolean;
  readonly entradas: number;
  readonly saidas: number;
  readonly saldo: number;
  /** Gasto da categoria filtrada no mes (0 sem celula); 0 sem categoria. */
  readonly serie: number;
}

export function selecionarEvolucao(
  evolucao: Analise,
  categoria: number | null,
): PontoEvolucaoSelecionado[] {
  return evolucao.meses.map((m) => ({
    mes: m.mes,
    semExtrato: m.sem_extrato,
    parcial: m.parcial,
    entradas: m.entradas,
    saidas: m.saidas,
    saldo: m.saldo,
    serie: categoria === null ? 0 : (celulaDe(evolucao, m.mes, categoria)?.total_centavos ?? 0),
  }));
}

export interface LinhaCategoria {
  /** `null` = saidas sem categoria. */
  readonly id: number | null;
  readonly nome: string;
  readonly centavos: number;
  readonly quantidade: number;
  /** Texto decimal do backend (so existe no periodo inteiro). */
  readonly percentual: string | null;
}

export const NOME_SEM_CATEGORIA = "Sem categoria";

function maiorPrimeiro(a: LinhaCategoria, b: LinhaCategoria): number {
  if (a.centavos !== b.centavos) {
    return a.centavos > b.centavos ? -1 : 1;
  }
  return a.nome.localeCompare(b.nome, "pt-BR");
}

/** Gastos por categoria do periodo (`categorias[]`) ou do mes em foco (celulas), maiores primeiro. */
export function selecionarCategorias(analise: Analise, foco: string | null): LinhaCategoria[] {
  const linhas: LinhaCategoria[] = [];
  if (foco === null) {
    for (const c of analise.categorias) {
      if (c.tipo === "saida" && (c.total_centavos !== 0 || c.quantidade > 0)) {
        linhas.push({
          id: c.categoria_id,
          nome: c.nome,
          centavos: c.total_centavos,
          quantidade: c.quantidade,
          percentual: c.percentual,
        });
      }
    }
    if (analise.sem_categoria.saidas !== 0) {
      linhas.push({
        id: null,
        nome: NOME_SEM_CATEGORIA,
        centavos: analise.sem_categoria.saidas,
        quantidade: analise.sem_categoria.quantidade,
        percentual: null,
      });
    }
  } else {
    for (const c of analise.celulas) {
      if (c.mes !== foco || c.tipo !== "saida") {
        continue;
      }
      const nome =
        c.categoria_id === null
          ? NOME_SEM_CATEGORIA
          : (analise.categorias.find((x) => x.categoria_id === c.categoria_id)?.nome ??
            `Categoria ${c.categoria_id}`);
      linhas.push({
        id: c.categoria_id,
        nome,
        centavos: c.total_centavos,
        quantidade: c.quantidade,
        percentual: null,
      });
    }
  }
  return linhas.sort(maiorPrimeiro);
}

/** Ordenacao por comparacao (sem subtracao): -1, 0 ou 1. */
function comparar(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

const RANQUE_SITUACAO: Readonly<Record<OrcamentoAnalise["situacao"], number>> = {
  estourou: 0,
  atencao: 1,
  ok: 2,
};

/** Metas do periodo (ja calculadas pelo backend), estouradas primeiro. */
export function selecionarMetas(analise: Analise): OrcamentoAnalise[] {
  return [...analise.orcamentos].sort(
    (a, b) =>
      comparar(RANQUE_SITUACAO[a.situacao], RANQUE_SITUACAO[b.situacao]) ||
      comparar(Number(b.percentual ?? 0), Number(a.percentual ?? 0)) ||
      comparar(a.categoria_id, b.categoria_id),
  );
}

const PRIORIDADE_INSIGHT: Readonly<Record<InsightApi["tipo"], number>> = {
  meta_estourada: 0,
  meta_em_atencao: 1,
  categoria_acima_media: 2,
  categoria_abaixo_media: 3,
  recorrente: 4,
  maiores_gastos: 5,
};

export interface InsightsSelecionados {
  /** Sem `maiores_gastos` (vai em `maiores`), na ordem de prioridade. */
  readonly insights: InsightApi[];
  readonly maiores: ItemGasto[];
}

/**
 * Insights do periodo, filtrados pela categoria selecionada; os maiores gastos tambem pelo mes
 * em foco (por prefixo da data). O backend ja calculou tudo para o periodo inteiro.
 */
export function selecionarInsights(analise: Analise, filtro: FiltroPainel): InsightsSelecionados {
  const { categoria, foco } = filtro;
  const insights = analise.insights
    .filter((i) => i.tipo !== "maiores_gastos")
    .filter((i) => categoria === null || i.categoria_id === categoria)
    .map((i, ordem) => ({ i, ordem }))
    .sort(
      (a, b) =>
        comparar(PRIORIDADE_INSIGHT[a.i.tipo], PRIORIDADE_INSIGHT[b.i.tipo]) ||
        comparar(a.ordem, b.ordem),
    )
    .map((x) => x.i);
  const itens = analise.insights.find((i) => i.tipo === "maiores_gastos")?.itens ?? [];
  const maiores = itens.filter(
    (g) =>
      (categoria === null || g.categoria_id === categoria) &&
      (foco === null || g.data.startsWith(`${foco}-`)),
  );
  return { insights, maiores };
}

/**
 * Contagem de lancamentos do recorte (so contagem, nao dinheiro): celula, categoria, mes em
 * foco ou o periodo inteiro (soma das contagens mensais).
 */
export function selecionarQuantidade(analise: Analise, filtro: FiltroPainel): number {
  const { categoria, foco } = filtro;
  if (categoria !== null && foco !== null) {
    return celulaDe(analise, foco, categoria)?.quantidade ?? 0;
  }
  if (categoria !== null) {
    return analise.categorias.find((c) => c.categoria_id === categoria)?.quantidade ?? 0;
  }
  if (foco !== null) {
    return analise.meses.find((m) => m.mes === foco)?.quantidade ?? 0;
  }
  let total = 0;
  for (const m of analise.meses) {
    total += m.quantidade;
  }
  return total;
}
