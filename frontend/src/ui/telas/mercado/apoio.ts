/** Funcoes pequenas da tela Mercado (so escolhem texto/cor; os numeros vem prontos da API). */
import { ehErroApi } from "../../../nucleo";
import type { AtivoMercado, IndicadorMercado, TipoAtivo } from "../../../nucleo/api/endpoints";
import {
  formatarNumeroE4,
  formatarReaisE4,
  formatarTaxaE4,
  mensagemDoCodigoMercado,
} from "../../../nucleo/mercado";

/** Cor estavel por posicao na lista (paleta de 8 series dos tokens): lista e grafico iguais. */
export function corDoAtivo(indice: number): string {
  return `var(--cor-serie-${(indice % 8) + 1})`;
}

/** Valor do indicador: taxa em % (Selic, CDI, IPCA) ou valor em R$ (PTAX, 4 casas). */
export function valorDoIndicador(ind: IndicadorMercado): string {
  return ind.grandeza === "valor" ? formatarReaisE4(ind.valor_e4, 4) : formatarTaxaE4(ind.taxa_e4);
}

/** Ultimo fechamento do ativo. Cambio em reais so quando o par e contra o real. */
export function valorDoAtivo(ativo: Pick<AtivoMercado, "codigo" | "tipo" | "ultimo_valor_e4">) {
  if (ativo.tipo === "moeda") {
    return ativo.codigo.endsWith("BRL=X")
      ? formatarReaisE4(ativo.ultimo_valor_e4, 4)
      : formatarNumeroE4(ativo.ultimo_valor_e4, 4);
  }
  if (ativo.tipo === "indice") {
    return `${formatarNumeroE4(ativo.ultimo_valor_e4, 0)} pts`;
  }
  return formatarNumeroE4(ativo.ultimo_valor_e4, 2);
}

export const ROTULOS_TIPO: Readonly<Record<TipoAtivo, string>> = {
  indice: "Índice",
  acao: "Ação",
  fii: "Fundo imobiliário",
  etf: "ETF",
  moeda: "Moeda",
  commodity: "Commodity",
};

const TEXTO_SEM_CONEXAO = "Você está sem conexão. Quando a rede voltar, tente de novo.";

/**
 * Texto do erro para o usuario: sem conexao, codigo RFC 7807 conhecido do mercado (texto
 * amigavel) ou a mensagem segura do cliente. O `detail` do servidor nunca aparece.
 */
export function mensagemDeErro(erro: unknown, offline: boolean): string {
  if (offline) {
    return TEXTO_SEM_CONEXAO;
  }
  if (ehErroApi(erro)) {
    return mensagemDoCodigoMercado(erro.codigo) ?? erro.mensagem;
  }
  return "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.";
}

/** So `http(s)://` vira link (manchete vem de feed de terceiros: nada de `javascript:`). */
export function linkSeguro(link: string): string | null {
  try {
    const url = new URL(link);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
