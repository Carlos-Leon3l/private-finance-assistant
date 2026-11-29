import { type KeyboardEvent, type RefObject, useCallback, useEffect, useRef } from "react";

const FOCAVEIS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function focaveis(raiz: HTMLElement): HTMLElement[] {
  return Array.from(raiz.querySelectorAll<HTMLElement>(FOCAVEIS));
}

/**
 * Foco preso numa camada modal (Folha, Dialogo): ao abrir foca `[data-autofoco]` (ou o 1o
 * focavel, ou o proprio container); Tab/Shift+Tab circulam dentro; Esc fecha; ao fechar
 * devolve o foco para quem abriu. Tambem trava a rolagem do fundo e marca `inert` em todo o
 * resto do <body> (a camada e um portal direto no <body>), para o fundo nao receber foco,
 * clique nem leitura enquanto a camada estiver aberta.
 *
 * Devolve o `onKeyDown` para pendurar no container.
 */
export function usePrenderFoco(
  aberto: boolean,
  container: RefObject<HTMLElement | null>,
  onFechar: () => void,
): (evento: KeyboardEvent<HTMLElement>) => void {
  const fechar = useRef(onFechar);
  fechar.current = onFechar;

  useEffect(() => {
    if (!aberto) {
      return undefined;
    }
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const raiz = container.current;
    if (raiz !== null) {
      const alvo = raiz.querySelector<HTMLElement>("[data-autofoco]") ?? focaveis(raiz)[0] ?? raiz;
      alvo.focus();
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const inertes: Element[] = [];
    const camada = raiz?.closest("body > *") ?? null;
    for (const filho of Array.from(document.body.children)) {
      if (filho !== camada && !filho.hasAttribute("inert")) {
        filho.setAttribute("inert", "");
        inertes.push(filho);
      }
    }
    return () => {
      for (const el of inertes) {
        el.removeAttribute("inert");
      }
      document.body.style.overflow = overflow;
      if (anterior?.isConnected) {
        anterior.focus();
      }
    };
  }, [aberto, container]);

  return useCallback(
    (evento: KeyboardEvent<HTMLElement>) => {
      if (evento.key === "Escape") {
        evento.stopPropagation();
        fechar.current();
        return;
      }
      if (evento.key !== "Tab" || container.current === null) {
        return;
      }
      const lista = focaveis(container.current);
      const primeiro = lista[0];
      const ultimo = lista[lista.length - 1];
      if (primeiro === undefined || ultimo === undefined) {
        evento.preventDefault();
        return;
      }
      const ativo = document.activeElement;
      if (evento.shiftKey && (ativo === primeiro || ativo === container.current)) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && ativo === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    },
    [container],
  );
}
