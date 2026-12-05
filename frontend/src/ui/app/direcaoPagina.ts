/**
 * Direcao da transicao entre paginas: ir para uma aba mais a direita na navegacao
 * desliza o conteudo para a esquerda ("avancar"); ir para uma aba anterior, para a
 * direita ("voltar"). O valor vai em `data-direcao-pagina` no <html> e o CSS de
 * `estilo/movimento.css` escolhe a animacao. Sem dependencia de React.
 */

export type DirecaoPagina = "avancar" | "voltar";

/** Indice da aba dona do caminho ("/" so casa exato; as demais por prefixo). */
export function indiceDaAba(caminhos: readonly string[], caminho: string): number {
  return caminhos.findIndex((c) =>
    c === "/" ? caminho === "/" : caminho === c || caminho.startsWith(`${c}/`),
  );
}

export function direcaoEntre(
  caminhos: readonly string[],
  origem: string,
  destino: string,
): DirecaoPagina {
  const de = indiceDaAba(caminhos, origem);
  const para = indiceDaAba(caminhos, destino);
  if (de < 0 || para < 0) return "avancar";
  return para < de ? "voltar" : "avancar";
}

export function marcarDirecaoPagina(direcao: DirecaoPagina): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.direcaoPagina = direcao;
  }
}
