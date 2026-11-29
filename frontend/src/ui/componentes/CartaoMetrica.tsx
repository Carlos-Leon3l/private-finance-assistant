import type { ReactNode } from "react";
import { formatarCentavos } from "../../nucleo";
import cartao from "./Cartao.module.css";
import { Icone } from "./Icone";
import { Skeleton } from "./Skeleton";

export interface VariacaoMetrica {
  /** Texto completo, ex.: "12% a mais que outubro". */
  readonly texto: string;
  readonly direcao: "sobe" | "desce" | "neutro";
  /** Se a mudanca e boa (entrada), ruim (saida) ou neutra: decide a cor, nunca sozinha. */
  readonly tom: "entrada" | "saida" | "neutra";
}

export interface PropsCartaoMetrica {
  readonly rotulo: string;
  /** Centavos inteiros (RNF-05). */
  readonly centavos: number | bigint;
  readonly variacao?: VariacaoMetrica;
  /** Selo ao lado da variacao, ex.: <Selo tom="saida">No vermelho</Selo>. */
  readonly selo?: ReactNode;
  /** Numero-heroi da tela (um por tela): valor maior. */
  readonly heroi?: boolean;
  /** Valor negativo pintado como saida (alem do sinal "-"). */
  readonly negativoComoSaida?: boolean;
  readonly carregando?: boolean;
}

const CLASSE_TOM = {
  entrada: cartao.variacaoEntrada,
  saida: cartao.variacaoSaida,
  neutra: cartao.variacaoNeutra,
} as const;

export function CartaoMetrica({
  rotulo,
  centavos,
  variacao,
  selo,
  heroi = false,
  negativoComoSaida = true,
  carregando = false,
}: PropsCartaoMetrica) {
  const classes = [cartao.cartao, cartao.metrica, heroi ? cartao.heroi : ""].join(" ");

  if (carregando) {
    return (
      <div className={classes} aria-busy="true">
        <p className={cartao.rotulo}>{rotulo}</p>
        <Skeleton largura="70%" altura={heroi ? "3.75rem" : "2.75rem"} />
        <Skeleton largura="45%" altura="1.25rem" />
        <span className="visualmente-oculto">Carregando valor</span>
      </div>
    );
  }

  const negativo = typeof centavos === "bigint" ? centavos < BigInt(0) : centavos < 0;
  const valorClasse = [cartao.valor, negativo && negativoComoSaida ? cartao.valorSaida : ""].join(
    " ",
  );

  return (
    <div className={classes}>
      <p className={cartao.rotulo}>{rotulo}</p>
      <p className={valorClasse}>{formatarCentavos(centavos)}</p>
      {variacao === undefined && selo === undefined ? null : (
        <div className={cartao.rodape}>
          {variacao === undefined ? null : (
            <span className={`${cartao.variacao} ${CLASSE_TOM[variacao.tom]}`}>
              <Icone nome={variacao.direcao} tamanho={16} />
              {variacao.texto}
            </span>
          )}
          {selo}
        </div>
      )}
    </div>
  );
}
