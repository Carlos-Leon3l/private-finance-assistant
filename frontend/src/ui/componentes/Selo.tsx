import type { ReactNode } from "react";
import { Icone, type NomeIcone } from "./Icone";
import estilos from "./Selo.module.css";

export type TomSelo = "neutro" | "entrada" | "saida" | "alerta";

const ICONE_PADRAO: Record<TomSelo, NomeIcone> = {
  neutro: "info",
  entrada: "sobe",
  saida: "desce",
  alerta: "alerta",
};

export interface PropsSelo {
  readonly tom?: TomSelo;
  /** Icone diferente do padrao do tom; `null` remove o icone. */
  readonly icone?: NomeIcone | null;
  readonly children: ReactNode;
}

/** Selo curto com icone + texto: a cor nunca e o unico sinal (RNF-04). */
export function Selo({ tom = "neutro", icone, children }: PropsSelo) {
  const nome = icone === undefined ? ICONE_PADRAO[tom] : icone;
  return (
    <span className={`${estilos.selo} ${estilos[tom]}`}>
      {nome === null ? null : <Icone nome={nome} tamanho={14} />}
      <span>{children}</span>
    </span>
  );
}
