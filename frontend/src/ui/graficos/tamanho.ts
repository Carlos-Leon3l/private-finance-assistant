import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * Largura em pixels reais do elemento (atualiza com `ResizeObserver`), para desenhar o SVG
 * 1:1 em vez de esticar um `viewBox` (texto, tracos e cantos mantem o tamanho). Sem
 * `ResizeObserver` (jsdom) ou antes da medida, devolve `padrao`.
 */
export function useLargura(ref: RefObject<HTMLElement | null>, padrao: number): number {
  const [largura, setLargura] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) {
      return undefined;
    }
    const medir = () => setLargura(Math.round(el.clientWidth));
    medir();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [ref]);
  return largura > 0 ? largura : padrao;
}
