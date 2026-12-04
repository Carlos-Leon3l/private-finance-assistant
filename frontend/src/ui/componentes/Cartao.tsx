import { type ReactNode, useId } from "react";
import estilos from "./Cartao.module.css";

export interface PropsCartao {
  /** Titulo visivel; tambem nomeia a regiao para leitores de tela. */
  readonly titulo?: ReactNode;
  readonly nivel?: 2 | 3;
  /** Conteudo a direita do titulo (ex.: um selo ou uma acao). */
  readonly extra?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

export function Cartao({ titulo, nivel = 2, extra, children, className }: PropsCartao) {
  const id = useId();
  const Titulo = nivel === 2 ? "h2" : "h3";
  return (
    <section
      className={`${estilos.cartao} ${className ?? ""}`}
      aria-labelledby={titulo === undefined ? undefined : id}
    >
      {titulo === undefined ? null : (
        <header className={estilos.cabecalho}>
          <Titulo id={id} className={estilos.titulo}>
            {titulo}
          </Titulo>
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}
