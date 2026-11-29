import type { ButtonHTMLAttributes, ReactNode } from "react";
import estilos from "./Botao.module.css";

export type VarianteBotao = "primario" | "secundario" | "perigo" | "fantasma";

export interface PropsBotao extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  readonly variante?: VarianteBotao;
  /** Enquanto true: desabilitado (evita duplo clique), `aria-busy` e indicador. */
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
  ...resto
}: PropsBotao) {
  const classes = [estilos.botao, estilos[variante], largo ? estilos.largo : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      {...resto}
      type={type}
      className={classes}
      disabled={disabled === true || carregando}
      aria-busy={carregando || undefined}
    >
      {carregando ? <span className={estilos.giro} aria-hidden="true" /> : icone}
      <span className={estilos.rotulo}>{children}</span>
      {carregando ? <span className="visualmente-oculto"> (aguarde)</span> : null}
    </button>
  );
}
