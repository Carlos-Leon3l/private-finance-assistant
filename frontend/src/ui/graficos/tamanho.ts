import { type RefObject, useLayoutEffect, useState } from "react";

export interface Dimensoes {
  readonly largura: number;
  readonly altura: number;
}

/**
 * Largura e altura em pixels reais do elemento (atualiza com `ResizeObserver`, no maximo uma
 * vez por quadro via `requestAnimationFrame`), para desenhar o SVG 1:1 em vez de esticar um
 * `viewBox` (texto, tracos e cantos mantem o tamanho). Sem `ResizeObserver` (jsdom) ou antes
 * da medida, devolve `0` (quem usa cai no padrao).
 */
export function useDimensoes(ref: RefObject<HTMLElement | null>): Dimensoes {
  const [dimensoes, setDimensoes] = useState<Dimensoes>({ largura: 0, altura: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) {
      return undefined;
    }
    const medir = () => {
      const largura = Math.round(el.clientWidth);
      const altura = Math.round(el.clientHeight);
      setDimensoes((atual) =>
        atual.largura === largura && atual.altura === altura ? atual : { largura, altura },
      );
    };
    medir();
    if (typeof ResizeObserver === "undefined") {
      return undefined;
    }
    let quadro = 0;
    const observador = new ResizeObserver(() => {
      if (quadro !== 0) {
        return;
      }
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        medir();
      });
    });
    observador.observe(el);
    return () => {
      observador.disconnect();
      if (quadro !== 0) {
        cancelAnimationFrame(quadro);
      }
    };
  }, [ref]);
  return dimensoes;
}

/** Largura medida (ou `padrao` antes da medida). */
export function useLargura(ref: RefObject<HTMLElement | null>, padrao: number): number {
  const { largura } = useDimensoes(ref);
  return largura > 0 ? largura : padrao;
}
