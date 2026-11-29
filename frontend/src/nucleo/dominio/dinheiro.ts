/**
 * Dinheiro em centavos inteiros (RNF-05).
 *
 * A formatacao usa apenas divisao inteira em `bigint`: nenhuma aritmetica fracionaria,
 * entao valores acima de 2^31 (e ate `Number.MAX_SAFE_INTEGER`) saem exatos.
 */

const CEM = BigInt(100);
const ZERO = BigInt(0);

/** Converte centavos para `bigint`, rejeitando o que nao for inteiro exato. */
export function paraCentavosInteiros(centavos: number | bigint): bigint {
  if (typeof centavos === "bigint") {
    return centavos;
  }
  if (!Number.isSafeInteger(centavos)) {
    throw new RangeError("centavos devem ser um inteiro exato (Number.isSafeInteger)");
  }
  return BigInt(centavos);
}

function agruparMilhares(digitos: string): string {
  let saida = "";
  for (let i = 0; i < digitos.length; i++) {
    const restantes = digitos.length - i;
    if (i > 0 && restantes % 3 === 0) {
      saida += ".";
    }
    saida += digitos[i];
  }
  return saida;
}

/**
 * Formata centavos inteiros em reais: `123456` -> `"R$ 1.234,56"`,
 * `-123456` -> `"-R$ 1.234,56"`, `-1` -> `"-R$ 0,01"`.
 *
 * @throws RangeError se `centavos` for `number` nao inteiro, `NaN`, infinito ou fora do
 * intervalo seguro (`Number.MAX_SAFE_INTEGER`).
 */
export function formatarCentavos(centavos: number | bigint): string {
  const valor = paraCentavosInteiros(centavos);
  const negativo = valor < ZERO;
  const absoluto = negativo ? -valor : valor;
  const reais = absoluto / CEM;
  const resto = absoluto % CEM;
  const textoCentavos = resto.toString().padStart(2, "0");
  return `${negativo ? "-" : ""}R$ ${agruparMilhares(reais.toString())},${textoCentavos}`;
}
