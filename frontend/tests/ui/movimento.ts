/** Simula `prefers-reduced-motion` (jsdom nao tem `matchMedia`). Devolve a limpeza. */
export function simularMovimentoReduzido(reduzido: boolean): () => void {
  const consulta = (media: string) => ({
    matches: reduzido && media.includes("prefers-reduced-motion"),
    media,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: consulta,
  });
  return () => {
    Reflect.deleteProperty(window, "matchMedia");
  };
}
