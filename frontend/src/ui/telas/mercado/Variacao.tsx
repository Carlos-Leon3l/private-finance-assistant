import { formatarVariacaoE4 } from "../../../nucleo/mercado";
import cartao from "../../componentes/Cartao.module.css";
import { Icone } from "../../componentes/Icone";

const CLASSE = {
  sobe: cartao.variacaoEntrada,
  desce: cartao.variacaoSaida,
  neutro: cartao.variacaoNeutra,
} as const;

/**
 * Variacao do mercado (pilula do CartaoMetrica): seta + texto com sinal + a palavra "alta",
 * "queda" ou "estável" (visivel para leitor de tela). Nunca so a cor. Sem valor: "—".
 */
export function VariacaoMercado({
  rotulo,
  taxaE4,
}: {
  /** Ex.: "Dia", "12 meses". */
  readonly rotulo: string;
  readonly taxaE4: number | null;
}) {
  const v = formatarVariacaoE4(taxaE4);
  return (
    <span>
      {rotulo}{" "}
      {v === null ? (
        <>
          <span aria-hidden="true">—</span>
          <span className="visualmente-oculto">sem dados</span>
        </>
      ) : (
        <span className={`${cartao.variacao} ${CLASSE[v.direcao]}`}>
          <Icone nome={v.direcao} tamanho={14} />
          <span>{v.texto}</span>
          <span className="visualmente-oculto"> ({v.palavra})</span>
        </span>
      )}
    </span>
  );
}
