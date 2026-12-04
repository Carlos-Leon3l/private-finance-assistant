/**
 * Variacao percentual para EXIBICAO (nao e dinheiro): inteiros/bigint, arredondamento
 * deterministico meio-afastando-do-zero a 1 casa decimal (decimos de ponto percentual).
 * Os centavos continuam exatamente como vieram da API; so o texto do percentual e derivado.
 */

export interface Variacao {
  readonly direcao: "sobe" | "desce" | "neutro";
  /** Ex.: `"12%"`, `"12,3%"`. Sempre sem sinal (a direcao diz se subiu ou caiu). */
  readonly texto: string;
}

/** Abaixo de 0,5 ponto percentual a variacao e "estavel". */
const LIMITE_ESTAVEL_DECIMOS = 5;

function textoDecimos(decimos: number): string {
  const inteiro = Math.floor(decimos / 10);
  const resto = decimos - inteiro * 10;
  return `${inteiro}${resto === 0 ? "" : `,${resto}`}%`;
}

/**
 * `(atual - anterior) / |anterior|` em decimos de ponto percentual, arredondado meio-afastando
 * do zero. `null` quando `anterior` e 0 (nao ha base de comparacao) ou nao sao inteiros.
 */
export function variacaoPercentual(atual: number, anterior: number): Variacao | null {
  if (!Number.isSafeInteger(atual) || !Number.isSafeInteger(anterior) || anterior === 0) {
    return null;
  }
  const a = BigInt(atual);
  const b = BigInt(anterior);
  const base = b < BigInt(0) ? -b : b;
  const numerador = (a - b) * BigInt(1000);
  const negativo = numerador < BigInt(0);
  const modulo = negativo ? -numerador : numerador;
  let quociente = modulo / base;
  if ((modulo % base) * BigInt(2) >= base) {
    quociente += BigInt(1);
  }
  const decimos = Number(quociente);
  if (decimos < LIMITE_ESTAVEL_DECIMOS) {
    return { direcao: "neutro", texto: textoDecimos(decimos) };
  }
  return { direcao: negativo ? "desce" : "sobe", texto: textoDecimos(decimos) };
}

const PADRAO_DECIMAL = /^(-?)(\d{1,12})(?:\.(\d{1,6}))?$/;

/** Percentual como o backend manda (decimal exato em texto) -> decimos inteiros (sem sinal). */
function decimosDoTexto(texto: string): { negativo: boolean; decimos: number } | null {
  const partes = PADRAO_DECIMAL.exec(texto.trim());
  if (partes === null) {
    return null;
  }
  const fracao = (partes[3] ?? "").padEnd(2, "0");
  const decimos =
    Number(partes[2]) * 10 + Number(fracao.charAt(0)) + (Number(fracao.charAt(1)) >= 5 ? 1 : 0);
  return { negativo: partes[1] === "-", decimos };
}

/** `"32.50"` -> `"32,5%"`; `"45.00"` -> `"45%"`; sem valor/invalido -> `null`. Sem sinal. */
export function formatarPercentualDoTexto(texto: string | null | undefined): string | null {
  if (texto === null || texto === undefined) {
    return null;
  }
  const lido = decimosDoTexto(texto);
  return lido === null ? null : textoDecimos(lido.decimos);
}

/** Fracao 0..N para a largura da barra (`"85.00"` -> `0.85`). Exibicao apenas. */
export function fracaoDoPercentual(texto: string | null | undefined): number {
  if (texto === null || texto === undefined) {
    return 0;
  }
  const lido = decimosDoTexto(texto);
  return lido === null ? 0 : lido.decimos / 1000;
}
