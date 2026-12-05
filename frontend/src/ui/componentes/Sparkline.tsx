import { pontosSparkline } from "../graficos/escala";

export interface PropsSparkline {
  /** Serie em ordem cronologica (centavos ou qualquer numero: so a forma importa). */
  readonly valores: readonly number[];
  /** Cor do traco (token CSS), ex.: "var(--cor-grafico-entrada)". */
  readonly cor?: string;
  readonly largura?: number;
  readonly altura?: number;
  /** Se informado, vira imagem com esse texto; senao e decorativa (aria-hidden). */
  readonly descricao?: string;
  readonly className?: string | undefined;
  /** `false`: o eixo vai do menor ao maior valor (cotacoes); padrao inclui o zero. */
  readonly incluirZero?: boolean;
}

/**
 * Mini-linha de tendencia: traco + ponto no ultimo valor. Decorativa por padrao (o numero
 * ao lado ja diz tudo); sem animacao, entao nada a reduzir em `prefers-reduced-motion`.
 */
export function Sparkline({
  valores,
  cor = "currentColor",
  largura = 76,
  altura = 30,
  descricao,
  className,
  incluirZero = true,
}: PropsSparkline) {
  const pontos = pontosSparkline(valores, largura, altura, incluirZero);
  const ultimo = pontos[pontos.length - 1];
  if (ultimo === undefined) {
    return null;
  }
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: decorativa (aria-hidden) ou com aria-label quando ha descricao.
    <svg
      className={className}
      width={largura}
      height={altura}
      viewBox={`0 0 ${largura} ${altura}`}
      focusable="false"
      {...(descricao === undefined
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": descricao })}
    >
      {pontos.length > 1 ? (
        <polyline
          points={pontos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}
          fill="none"
          stroke={cor}
          strokeWidth={1.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ) : null}
      <circle cx={ultimo.x} cy={ultimo.y} r={2.6} fill={cor} />
    </svg>
  );
}
