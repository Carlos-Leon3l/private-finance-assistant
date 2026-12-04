import { type KeyboardEvent, useCallback, useRef, useState } from "react";

/**
 * Foco itinerante (roving tabindex) para listas de itens clicaveis dos graficos: so UM item
 * fica na ordem de Tab; as setas (e Home/End) movem o foco entre os itens; Enter e Espaco
 * alternam a selecao. `proximas`/`anteriores` dizem quais teclas andam (meses: <- ->;
 * linhas verticais: tambem cima/baixo).
 */
export function useFocoItinerante(
  total: number,
  inicial: number,
  teclas: { readonly proxima: readonly string[]; readonly anterior: readonly string[] },
) {
  const itens = useRef<Array<HTMLElement | SVGElement | null>>([]);
  const [atual, setAtual] = useState(inicial);
  const indice = Math.max(0, Math.min(total - 1, atual));

  const registrar = useCallback(
    (i: number) => (el: HTMLElement | SVGElement | null) => {
      itens.current[i] = el;
    },
    [],
  );

  /**
   * `alternar` so e chamado para Enter/Espaco quando o item NAO e um <button> (nele o
   * navegador ja dispara o clique; tratar de novo alternaria duas vezes). Passe `null` num
   * <button>.
   */
  const aoTeclar = (evento: KeyboardEvent<Element>, i: number, alternar: (() => void) | null) => {
    const { key } = evento;
    if ((key === "Enter" || key === " ") && alternar !== null) {
      evento.preventDefault();
      alternar();
      return;
    }
    let destino: number | null = null;
    if (teclas.proxima.includes(key)) {
      destino = Math.min(total - 1, i + 1);
    } else if (teclas.anterior.includes(key)) {
      destino = Math.max(0, i - 1);
    } else if (key === "Home") {
      destino = 0;
    } else if (key === "End") {
      destino = total - 1;
    }
    if (destino !== null) {
      evento.preventDefault();
      setAtual(destino);
      itens.current[destino]?.focus();
    }
  };

  return { indice, setAtual, registrar, aoTeclar };
}
