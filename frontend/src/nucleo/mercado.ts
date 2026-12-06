/**
 * Mercado (RF-07): SO FORMATACAO dos inteiros da API (escala e4). Nenhuma conta financeira:
 * variacoes, base 100, acumulados e o estado "desatualizado" ja vem prontos do backend.
 *
 * - `taxa_e4`: percentual x 10^4 (ex.: 112500 = 11,25%).
 * - `valor_e4`: valor x 10^4 (ex.: PTAX 54321 = R$ 5,4321; base 100: 1000000 = 100).
 *
 * Tudo com inteiros: o texto e montado por divisao inteira, nunca com `float`.
 */

export type DirecaoVariacao = "sobe" | "desce" | "neutro";

export interface VariacaoFormatada {
  /** Com sinal, ex.: "+1,23%", "-0,40%", "0,00%". */
  readonly texto: string;
  readonly direcao: DirecaoVariacao;
  /** Palavra para nao depender so da cor: "alta", "queda" ou "estável". */
  readonly palavra: "alta" | "queda" | "estável";
}

function ehInteiro(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor);
}

/** Separador de milhar com ponto ("1234567" -> "1.234.567"). */
function milhares(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * `valor_e4` -> texto com `casas` decimais (0 a 4), arredondamento meio-afastando-do-zero.
 * Devolve o modulo (sem sinal) e se e negativo.
 */
function partesE4(valorE4: number, casas: number): { negativo: boolean; texto: string } {
  const c = Math.max(0, Math.min(4, Math.trunc(casas)));
  const negativo = valorE4 < 0;
  const modulo = Math.abs(valorE4);
  const divisor = 10 ** (4 - c);
  // Inteiro / inteiro com resto: arredonda sem float.
  let unidades = Math.floor(modulo / divisor);
  if ((modulo % divisor) * 2 >= divisor) {
    unidades += 1;
  }
  const fator = 10 ** c;
  const inteiro = Math.floor(unidades / fator);
  const fracao = unidades % fator;
  const texto =
    c === 0
      ? milhares(String(inteiro))
      : `${milhares(String(inteiro))},${String(fracao).padStart(c, "0")}`;
  return { negativo: negativo && unidades !== 0, texto };
}

/** Numero e4 em pt-BR: `formatarNumeroE4(1234567890, 2)` -> "123.456,79". */
export function formatarNumeroE4(valorE4: number | null | undefined, casas = 2): string {
  if (!ehInteiro(valorE4)) {
    return "—";
  }
  const { negativo, texto } = partesE4(valorE4, casas);
  return `${negativo ? "-" : ""}${texto}`;
}

/** Taxa e4 em %: `formatarTaxaE4(112500)` -> "11,25%". Sem sinal de "+". */
export function formatarTaxaE4(taxaE4: number | null | undefined, casas = 2): string {
  return ehInteiro(taxaE4) ? `${formatarNumeroE4(taxaE4, casas)}%` : "—";
}

/** Valor e4 em reais: `formatarReaisE4(54321, 4)` -> "R$ 5,4321". */
export function formatarReaisE4(valorE4: number | null | undefined, casas = 2): string {
  if (!ehInteiro(valorE4)) {
    return "—";
  }
  const { negativo, texto } = partesE4(valorE4, casas);
  return `${negativo ? "-" : ""}R$ ${texto}`;
}

/** Ponto em base 100 (`1000000` = 100): "103,45". */
export function formatarBase100(valorE4: number | null | undefined): string {
  return formatarNumeroE4(valorE4, 2);
}

/**
 * Variacao e4 (percentual x 10^4) com sinal e palavra. O que arredonda para 0,00% e
 * "estável" (sem sinal): a direcao segue o TEXTO mostrado, nunca um resto invisivel.
 */
export function formatarVariacaoE4(taxaE4: number | null | undefined): VariacaoFormatada | null {
  if (!ehInteiro(taxaE4)) {
    return null;
  }
  const { negativo, texto } = partesE4(taxaE4, 2);
  if (texto === "0,00") {
    return { texto: "0,00%", direcao: "neutro", palavra: "estável" };
  }
  return negativo
    ? { texto: `-${texto}%`, direcao: "desce", palavra: "queda" }
    : { texto: `+${texto}%`, direcao: "sobe", palavra: "alta" };
}

/** Frase para leitor de tela: "alta de 1,23%", "queda de 0,40%", "estável". */
export function descreverVariacao(v: VariacaoFormatada): string {
  return v.direcao === "neutro" ? "estável" : `${v.palavra} de ${v.texto.slice(1)}`;
}

const PADRAO_DATA = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-12-04" (ou ISO com hora) -> "04/12/2026"; fora do formato -> o proprio texto. */
export function formatarDataMercado(texto: string | null | undefined): string {
  if (texto === null || texto === undefined) {
    return "—";
  }
  const m = PADRAO_DATA.exec(texto);
  return m === null ? texto : `${m[3]}/${m[2]}/${m[1]}`;
}

/** "2026-12-04" -> "04/12" (eixo do grafico). */
export function formatarDiaMes(texto: string): string {
  const m = PADRAO_DATA.exec(texto);
  return m === null ? texto : `${m[3]}/${m[2]}`;
}

/**
 * Instante ISO (com fuso) -> "04/12/2026 às 18:30" no fuso do navegador. Invalido -> "—".
 * Exibicao apenas (sem conta de mercado).
 */
export function formatarInstante(iso: string | null | undefined): string {
  if (iso === null || iso === undefined) {
    return "—";
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  const dois = (n: number) => String(n).padStart(2, "0");
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} às ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export const PERIODOS_MERCADO = ["1m", "6m", "1a", "5a"] as const;
export type PeriodoMercado = (typeof PERIODOS_MERCADO)[number];

export const ROTULOS_PERIODO: Readonly<Record<PeriodoMercado, string>> = {
  "1m": "1 mês",
  "6m": "6 meses",
  "1a": "1 ano",
  "5a": "5 anos",
};

export function ehPeriodoMercado(texto: string | null | undefined): texto is PeriodoMercado {
  return (
    texto !== null && texto !== undefined && (PERIODOS_MERCADO as readonly string[]).includes(texto)
  );
}

/** Ticker aceito pela API (mesma regra do backend). */
export const PADRAO_TICKER = /^[A-Z0-9.^=-]{1,15}$/;
export const LIMITE_ATIVOS = 30;
/** Teto de cada lista pessoal (RF-11). */
export const LIMITE_PESSOAL = 20;
/** Teto de codigos distintos coletados somando a casa e todas as listas pessoais. */
export const LIMITE_CODIGOS_COLETA = 120;

/** Texto do ticker como o usuario digitou -> forma enviada (sem espacos, maiusculas). */
export function normalizarTicker(texto: string): string {
  return texto.trim().toUpperCase();
}

/** Mensagem do campo de ticker, ou `null` se valido. */
export function validarTicker(texto: string): string | null {
  const t = normalizarTicker(texto);
  if (t === "") {
    return "Informe o código do ativo, como PETR4.SA ou ^BVSP.";
  }
  return PADRAO_TICKER.test(t)
    ? null
    : "Use até 15 letras, números ou os sinais . ^ = - (ex.: PETR4.SA, USDBRL=X).";
}

/** Mensagem do campo de nome, ou `null` se valido. */
export function validarNome(texto: string): string | null {
  const t = texto.trim();
  if (t === "") {
    return "Dê um nome para reconhecer na lista.";
  }
  return t.length > 80 ? "Use no máximo 80 caracteres." : null;
}

/** So feeds `https://` com host (a API revalida e bloqueia endereco privado). */
export function validarUrlFeed(texto: string): string | null {
  const t = texto.trim();
  if (t === "") {
    return "Informe o endereço do feed (RSS ou Atom).";
  }
  let url: URL;
  try {
    url = new URL(t);
  } catch {
    return "Endereço inválido. Cole o endereço completo do feed, que começa com https";
  }
  if (url.protocol !== "https:" || url.hostname === "") {
    return "Use um endereço seguro, que comece com https";
  }
  return null;
}

/** Codigos RFC 7807 do mercado -> texto amigavel (o `detail` do servidor nunca aparece). */
const MENSAGENS_MERCADO: Readonly<Record<string, string>> = {
  ativo_duplicado: "Esse ativo já está na lista.",
  fonte_duplicada: "Essa fonte de notícias já está na lista.",
  limite_ativos: `A lista da casa já tem ${LIMITE_ATIVOS} ativos, o máximo. Remova um para incluir outro.`,
  limite_lista_pessoal: `Sua lista já tem ${LIMITE_PESSOAL} ativos, o máximo. Remova um para incluir outro.`,
  limite_coleta: `O assistente já acompanha ${LIMITE_CODIGOS_COLETA} códigos diferentes, somando as listas de todos. Escolha um que já esteja na lista da casa ou peça para alguém remover um código.`,
  ja_na_casa: "Esse ativo já está na lista da casa, e você já o acompanha por lá.",
  so_admin: "Só quem administra o assistente pode mudar a lista da casa e as fontes de notícias.",
  mercado_invalido:
    "Algum campo não foi aceito. Confira o código do ativo, o nome ou o endereço do feed (só https).",
  validacao: "Algum campo está vazio ou num formato não aceito. Confira e tente de novo.",
  codigos_invalidos: "Algum código de ativo da lista é inválido.",
  nao_encontrado: "Esse item não existe mais. A lista foi atualizada.",
};

/** Mensagem amigavel por codigo; `undefined` = use a mensagem padrao do cliente. */
export function mensagemDoCodigoMercado(codigo: string): string | undefined {
  return MENSAGENS_MERCADO[codigo];
}
