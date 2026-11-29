import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from "react";
import estilos from "./Botao.module.css";

export type VarianteBotao = "primario" | "secundario" | "perigo" | "fantasma";

export interface PropsBotao extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  readonly variante?: VarianteBotao;
  /**
   * Enquanto true: `aria-disabled` + `aria-busy` e indicador; clique e envio de formulario
   * sao bloqueados (sem duplo clique). NAO usa `disabled`, para o foco nao cair no <body>
   * (num dialogo, isso tiraria o foco de dentro do modal).
   */
  readonly carregando?: boolean;
  readonly type?: "button" | "submit" | "reset";
  /** Ocupa a largura toda (bom para a acao principal no celular). */
  readonly largo?: boolean;
  readonly icone?: ReactNode;
  readonly children: ReactNode;
}

export function Botao({
  variante = "primario",
  carregando = false,
  type = "button",
  largo = false,
  icone,
  disabled,
  className,
  children,
  onClick,
  ...resto
}: PropsBotao) {
  const classes = [estilos.botao, estilos[variante], largo ? estilos.largo : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  const aoClicar = (evento: MouseEvent<HTMLButtonElement>) => {
    if (carregando) {
      // Bloqueia tambem o submit/reset implicito do formulario.
      evento.preventDefault();
      return;
    }
    onClick?.(evento);
  };
  return (
    <button
      {...resto}
      type={type}
      className={classes}
      disabled={disabled}
      aria-disabled={carregando || undefined}
      aria-busy={carregando || undefined}
      onClick={aoClicar}
    >
      {carregando ? <span className={estilos.giro} aria-hidden="true" /> : icone}
      <span className={estilos.rotulo}>{children}</span>
      {carregando ? <span className="visualmente-oculto"> (aguarde)</span> : null}
    </button>
  );
}
