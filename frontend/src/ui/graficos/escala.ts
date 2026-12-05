/**
 * Escala dos graficos: so proporcao visual (numeros em % para desenhar), nunca dinheiro.
 * Os valores entram em centavos inteiros; o texto mostrado usa o nucleo.
 */

/** Teto "redondo" (1, 2, 2,5, 5 x 10^n) >= `magnitude`. Zero, negativo ou NaN -> 100 (R$ 1). */
export function tetoRedondo(magnitude: number): number {
  if (!(magnitude > 0) || !Number.isFinite(magnitude)) {
    return 100;
  }
  const ordem = 10 ** Math.floor(Math.log10(magnitude));
  for (const m of [1, 2, 2.5, 5, 10]) {
    const teto = m * ordem;
    // 2,5 x 1 = 2,5 centavos nao e um teto inteiro: pula.
    if (Number.isInteger(teto) && teto >= magnitude) {
      return teto;
    }
  }
  return Math.round(10 * ordem);
}

/** Fracao COM SINAL de `valor` sobre `teto`, em %, limitada a [-100, 100]. */
export function percentual(valor: number, teto: number): number {
  if (!(teto > 0) || !Number.isFinite(valor) || valor === 0) {
    return 0;
  }
  return Math.max(-100, Math.min(100, (valor / teto) * 100));
}

/** Dominio do eixo: teto acima de zero e teto abaixo de zero (ambos >= 0). */
export interface Dominio {
  readonly positivo: number;
  readonly negativo: number;
}

/**
 * Se houver negativos e positivos, o lado negativo ocupa pelo menos 1/5 do positivo, para a
 * linha do zero nunca colar no rotulo de baixo. Sem negativos: `negativo` = 0.
 */
export function dominio(valores: readonly number[]): Dominio {
  let maior = 0;
  let menor = 0;
  for (const v of valores) {
    if (Number.isFinite(v)) {
      maior = Math.max(maior, v);
      menor = Math.min(menor, v);
    }
  }
  if (menor === 0) {
    return { positivo: tetoRedondo(maior), negativo: 0 };
  }
  if (maior === 0) {
    return { positivo: 0, negativo: tetoRedondo(-menor) };
  }
  const positivo = tetoRedondo(maior);
  return { positivo, negativo: tetoRedondo(Math.max(-menor, positivo / 5)) };
}

/** Posicao (em %, a partir do topo) de um valor no eixo vertical do dominio. */
export function posicaoNoEixo(valor: number, d: Dominio): number {
  const total = d.positivo + d.negativo;
  if (!(total > 0)) {
    return 100;
  }
  return Math.max(0, Math.min(100, ((d.positivo - valor) / total) * 100));
}

/** Marcas do eixo Y (valor em centavos + posicao em %), sem repetir o zero. */
export function marcasDoEixo(d: Dominio): Array<{ valor: number; posicao: number }> {
  let valores: number[];
  if (d.negativo === 0) {
    valores = [d.positivo, Math.round(d.positivo / 2), 0];
  } else if (d.positivo === 0) {
    valores = [0, -Math.round(d.negativo / 2), -d.negativo];
  } else {
    valores = [d.positivo, 0, -d.negativo];
  }
  return [...new Set(valores)].map((valor) => ({ valor, posicao: posicaoNoEixo(valor, d) }));
}

/** `useId()` do React tem ":" (invalido dentro de url(#...)). */
export function idSvg(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "");
}

/**
 * Pontos de uma sparkline em pixels (so proporcao visual; os valores sao centavos mas aqui
 * viram posicao). O zero entra no dominio, como na maquete aprovada. 1 valor -> centro.
 */
export function pontosSparkline(
  valores: readonly number[],
  largura: number,
  altura: number,
  incluirZero = true,
): Array<{ x: number; y: number }> {
  const finitos = valores.filter((v) => Number.isFinite(v));
  if (finitos.length === 0) {
    return [];
  }
  // Cotacoes (mercado) usam so a faixa dos proprios valores: com o zero, a linha ficaria reta.
  const maximo = incluirZero ? Math.max(...finitos, 1) : Math.max(...finitos);
  const minimo = incluirZero ? Math.min(...finitos, 0) : Math.min(...finitos);
  const faixa = maximo - minimo || 1;
  const n = finitos.length;
  return finitos.map((v, i) => ({
    x: n === 1 ? largura / 2 : (i * largura) / (n - 1),
    y: altura - 2 - ((v - minimo) / faixa) * (altura - 4),
  }));
}
