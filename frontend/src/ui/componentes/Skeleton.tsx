import estilos from "./Skeleton.module.css";

export interface PropsSkeleton {
  /** Dimensoes FIXAS (CSS), iguais as do conteudo final: sem salto de layout (CLS). */
  readonly largura: string;
  readonly altura: string;
  readonly forma?: "linha" | "bloco" | "circulo";
}

/**
 * Placeholder decorativo (aria-hidden). Quem usa anuncia o carregamento uma vez
 * (ex.: `aria-busy` + texto "Carregando" visualmente oculto).
 */
export function Skeleton({ largura, altura, forma = "linha" }: PropsSkeleton) {
  return (
    <span
      aria-hidden="true"
      className={`${estilos.skeleton} ${estilos[forma]}`}
      style={{ width: largura, height: altura }}
    />
  );
}
