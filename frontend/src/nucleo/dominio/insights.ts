/**
 * Texto pt-BR dos insights (RF-02). O backend manda so `tipo` + numeros; a frase e montada
 * aqui. Nenhuma conta: os valores e percentuais exibidos sao os do payload.
 */
import type { InsightApi } from "../api/endpoints";
import { formatarCentavos } from "./dinheiro";
import { formatarPercentualDoTexto } from "./variacao";

export type TomInsight = "alerta" | "saida" | "info" | "bom";

export interface TextoInsight {
  readonly tom: TomInsight;
  /** Glifo curto e decorativo (o texto ja diz tudo). */
  readonly icone: string;
  readonly titulo: string;
  readonly detalhe?: string;
}

export type NomeDaCategoria = (id: number | null | undefined) => string;

function percentual(i: InsightApi): string {
  return formatarPercentualDoTexto(i.variacao?.replace(/^-/, "")) ?? "";
}

function dinheiro(centavos: number | null | undefined): string {
  return centavos === null || centavos === undefined ? "" : formatarCentavos(centavos);
}

/** Frase de um insight; `null` para `maiores_gastos` (tem lista propria). */
export function textoDoInsight(i: InsightApi, nome: NomeDaCategoria): TextoInsight | null {
  const categoria = nome(i.categoria_id);
  const agoraDeMedia = `${dinheiro(i.valor_centavos)} agora · média de ${dinheiro(i.referencia_centavos)}`;
  const gastoDeLimite = `${dinheiro(i.valor_centavos)} de ${dinheiro(i.referencia_centavos)}`;
  switch (i.tipo) {
    case "categoria_acima_media":
      return {
        tom: "saida",
        icone: "↑",
        titulo: `${categoria} está ${percentual(i)} acima da média dos períodos anteriores.`,
        detalhe: agoraDeMedia,
      };
    case "categoria_abaixo_media":
      return {
        tom: "bom",
        icone: "↓",
        titulo: `${categoria} caiu ${percentual(i)} em relação à média dos períodos anteriores.`,
        detalhe: agoraDeMedia,
      };
    case "meta_estourada":
      return {
        tom: "saida",
        icone: "!",
        titulo: `Meta de ${categoria} estourada: ${percentual(i)} do limite.`,
        detalhe: gastoDeLimite,
      };
    case "meta_em_atencao":
      return {
        tom: "alerta",
        icone: "!",
        titulo: `Meta de ${categoria} em ${percentual(i)} do limite.`,
        detalhe: gastoDeLimite,
      };
    case "recorrente": {
      const descricao = i.descricao ?? "Um gasto";
      return {
        tom: "info",
        icone: "↻",
        titulo: `${descricao} se repete quase todo mês.`,
        detalhe: `Cerca de ${dinheiro(i.valor_centavos)} por mês · ${categoria}`,
      };
    }
    case "maiores_gastos":
      return null;
  }
}

/** Quantos insights mostrar (os de maior prioridade primeiro; recorrentes sao muitos). */
export const MAX_INSIGHTS_VISIVEIS = 6;
/** Dos visiveis, no maximo este tanto pode ser de gastos recorrentes. */
export const MAX_RECORRENTES_VISIVEIS = 3;

/** Corta a lista (ja ordenada por prioridade) respeitando os limites acima. */
export function limitarInsights(insights: readonly InsightApi[]): InsightApi[] {
  const saida: InsightApi[] = [];
  let recorrentes = 0;
  for (const i of insights) {
    if (saida.length >= MAX_INSIGHTS_VISIVEIS) {
      break;
    }
    if (i.tipo === "recorrente") {
      if (recorrentes >= MAX_RECORRENTES_VISIVEIS) {
        continue;
      }
      recorrentes += 1;
    }
    saida.push(i);
  }
  return saida;
}
