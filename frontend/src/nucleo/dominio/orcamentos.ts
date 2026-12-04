/**
 * Metas mensais (orcamentos) em TypeScript puro: leitura e escrita de valores em reais
 * sem aritmetica de ponto flutuante. Centavos sempre em `number` inteiro seguro (o que a
 * API recebe), com contas feitas em `bigint`.
 */
import type { Orcamento } from "../api/endpoints";
import type { ErroComCodigo } from "./categorias";
import { formatarCentavos } from "./dinheiro";

/** Teto da API para `limite_centavos` (10^12 centavos = R$ 10.000.000.000,00). */
export const LIMITE_META_CENTAVOS = BigInt("1000000000000");

export const MENSAGEM_META_MAXIMA = "Valor máximo: R$ 10.000.000.000,00.";

export const MENSAGEM_META_INVALIDA =
  "Use um valor em reais maior que zero, com no máximo 2 casas (ex.: 1.200 ou 450,50).";

export type ResultadoValor =
  | { readonly ok: true; readonly centavos: number }
  | { readonly ok: false; readonly mensagem: string };

const CEM = BigInt(100);
const ZERO = BigInt(0);

/** `1.200`, `1.200,50`, `450`, `450,5` (separador de milhar com ponto, decimal com virgula). */
const PADRAO_PT = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;
/** `1200.50`, `1.5` (decimal com ponto, usado quando nao ha virgula nem milhar). */
const PADRAO_PONTO = /^(\d+)\.(\d{1,2})$/;

/**
 * Le o valor digitado em reais e devolve centavos inteiros. Aceita prefixo `R$`, espacos,
 * milhar com ponto e centavos com virgula ou ponto. Rejeita negativo, zero, vazio e mais
 * de 2 casas decimais. Nunca passa por `Number` antes de chegar em centavos.
 */
export function parseReaisParaCentavos(entrada: string): ResultadoValor {
  const limpo = entrada.replace(/^R\$/i, "").replace(/\s+/g, "");
  const pt = PADRAO_PT.exec(limpo);
  const ponto = pt === null ? PADRAO_PONTO.exec(limpo) : null;
  if (pt === null && ponto === null) {
    return { ok: false, mensagem: MENSAGEM_META_INVALIDA };
  }
  const inteiro = pt !== null ? (pt[1] ?? "").replace(/\./g, "") : (ponto?.[1] ?? "");
  const decimal = pt !== null ? (pt[2] ?? "") : (ponto?.[2] ?? "");
  // "5" vira 50 centavos; "05" vira 5; ausente vira 0.
  const centavosDoDecimal = BigInt(`${decimal}00`.slice(0, 2));
  const total = BigInt(inteiro) * CEM + centavosDoDecimal;
  if (total <= ZERO) {
    return { ok: false, mensagem: MENSAGEM_META_INVALIDA };
  }
  if (total > LIMITE_META_CENTAVOS) {
    return { ok: false, mensagem: MENSAGEM_META_MAXIMA };
  }
  return { ok: true, centavos: Number(total) };
}

/** Texto para o campo de edicao: `1200` -> "1200", `120050` -> "1200,50" (sem `R$`). */
export function centavosParaCampo(centavos: number | undefined): string {
  if (centavos === undefined) {
    return "";
  }
  const valor = BigInt(centavos);
  const reais = valor / CEM;
  const resto = valor % CEM;
  return resto === ZERO ? reais.toString() : `${reais},${resto.toString().padStart(2, "0")}`;
}

/** Meta na lista: `R$ 1.200` quando e inteira, senao `R$ 1.200,50`. */
export function formatarMetaReais(centavos: number): string {
  const texto = formatarCentavos(centavos);
  return BigInt(centavos) % CEM === ZERO ? texto.slice(0, -3) : texto;
}

/** Mapa `categoria_id -> limite em centavos` para consultas rapidas por linha. */
export function mapaMetas(orcamentos: readonly Orcamento[]): ReadonlyMap<number, number> {
  return new Map(orcamentos.map((o): [number, number] => [o.categoria_id, o.limite_centavos]));
}

/** Erro ao salvar uma meta, em portugues (sem o `detail` do servidor). */
export function mensagemErroMeta(erro: ErroComCodigo): string {
  if (erro.status === 422) {
    return "Não consegui salvar a meta. Confira o valor e tente de novo.";
  }
  if (erro.status === 404) {
    return "Essa categoria não existe mais. A lista foi atualizada.";
  }
  return erro.mensagem;
}
