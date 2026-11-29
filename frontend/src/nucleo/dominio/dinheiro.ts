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

const UNIDADES_COMPACTAS: ReadonlyArray<readonly [bigint, string]> = [
  [BigInt(100_000_000_000), "bi"],
  [BigInt(100_000_000), "mi"],
  [BigInt(100_000), "mil"],
];

/** Divide arredondando metade para cima (inteiros nao negativos). */
function dividirArredondando(a: bigint, b: bigint): bigint {
  return (a * BigInt(2) + b) / (b * BigInt(2));
}

/**
 * Formato curto para eixos e rotulos de grafico (nunca para o valor principal):
 * `85_000` -> `"R$ 850"`, `123_456` -> `"R$ 1,2 mil"`, `250_000_000` -> `"R$ 2,5 mi"`.
 * Uma casa decimal, arredondada; `",0"` some. Sem aritmetica fracionaria.
 *
 * @throws RangeError nas mesmas condicoes de `formatarCentavos`.
 */
export function formatarCentavosCompacto(centavos: number | bigint): string {
  const valor = paraCentavosInteiros(centavos);
  const negativo = valor < ZERO;
  const absoluto = negativo ? -valor : valor;
  const sinal = negativo ? "-" : "";
  const DEZ = BigInt(10);

  for (let i = 0; i < UNIDADES_COMPACTAS.length; i++) {
    const [unidade, sufixo] = UNIDADES_COMPACTAS[i] as readonly [bigint, string];
    if (absoluto < unidade) {
      continue;
    }
    let decimos = dividirArredondando(absoluto * DEZ, unidade);
    let nome = sufixo;
    // 999.960 reais arredonda para "1000 mil": sobe para a unidade de cima.
    const acima = UNIDADES_COMPACTAS[i - 1];
    if (acima !== undefined && decimos >= (acima[0] / unidade) * DEZ) {
      decimos = dividirArredondando(absoluto * DEZ, acima[0]);
      nome = acima[1];
    }
    const inteiro = decimos / DEZ;
    const decimal = decimos % DEZ;
    const grupos = agruparMilhares(inteiro.toString());
    const texto = decimal === ZERO ? grupos : `${grupos},${decimal}`;
    return `${sinal}R$ ${texto} ${nome}`;
  }
  const reais = dividirArredondando(absoluto, CEM);
  if (reais === ZERO) {
    return "R$ 0";
  }
  if (reais === BigInt(1000)) {
    return `${sinal}R$ 1 mil`;
  }
  return `${sinal}R$ ${reais.toString()}`;
}
