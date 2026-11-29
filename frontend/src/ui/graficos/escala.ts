/** Teto "redondo" para o eixo (1, 2, 2,5, 5 x 10^n), em centavos inteiros. */
export function tetoRedondo(valor: number): number {
  if (!(valor > 0)) {
    return 100;
  }
  const magnitude = 10 ** Math.floor(Math.log10(valor));
  for (const m of [1, 2, 2.5, 5, 10]) {
    const teto = Math.round(m * magnitude);
    if (teto >= valor) {
      return teto;
    }
  }
  return Math.round(10 * magnitude);
}

/** Fracao 0..100 (para largura/altura em %). So proporcao visual, nunca dinheiro. */
export function percentual(valor: number, teto: number): number {
  if (!(teto > 0) || !(valor > 0)) {
    return 0;
  }
  return Math.min(100, (valor / teto) * 100);
}

/** `useId()` do React tem ":" (invalido dentro de url(#...)). */
export function idSvg(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "");
}
