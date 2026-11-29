import { useId } from "react";
import { formatarCentavos } from "../../nucleo";
import { idSvg, percentual } from "./escala";
import estilos from "./Graficos.module.css";

export interface ItemBarra {
  readonly chave: string;
  readonly rotulo: string;
  /**
   * Centavos inteiros (ex.: total gasto na categoria). Negativo (estorno maior que o gasto)
   * vira barra so contornada, com o rotulo "negativo" e o valor com sinal.
   */
  readonly centavos: number;
}

export interface PropsBarrasHorizontais {
  readonly titulo: string;
  readonly descricao?: string;
  readonly itens: readonly ItemBarra[];
  /** Cor das barras (uma serie so: mesma cor em todas). Padrao: serie 1 (terracota). */
  readonly cor?: string;
  readonly rotuloColuna?: string;
}

/**
 * Ranking em barras horizontais com rotulos diretos (nome em cima, valor na ponta).
 * Uma serie so: sem legenda (o titulo diz o que e). Tabela equivalente em <details>.
 */
export function BarrasHorizontais({
  titulo,
  descricao,
  itens,
  cor = "var(--cor-serie-1)",
  rotuloColuna = "Valor",
}: PropsBarrasHorizontais) {
  const base = idSvg(useId());
  const maximo = Math.max(0, ...itens.map((i) => Math.abs(i.centavos)));
  return (
    <figure
      className={estilos.grafico}
      aria-labelledby={`${base}-titulo`}
      aria-describedby={descricao === undefined ? undefined : `${base}-descricao`}
    >
      <figcaption className={estilos.legenda}>
        <span id={`${base}-titulo`} className={estilos.titulo}>
          {titulo}
        </span>
        {descricao === undefined ? null : (
          <span id={`${base}-descricao`} className={estilos.descricao}>
            {descricao}
          </span>
        )}
      </figcaption>

      <ol className={estilos.ranking}>
        {itens.map((item) => {
          const p = Math.abs(percentual(item.centavos, maximo));
          const negativo = item.centavos < 0;
          const valor = formatarCentavos(item.centavos);
          return (
            <li key={item.chave} className={estilos.linhaRanking}>
              <span className={estilos.rotuloRanking}>
                {item.rotulo}
                {negativo ? <span className={estilos.marcaNegativo}> · negativo</span> : null}
              </span>
              <span className={`${estilos.valorRanking} numero`}>{valor}</span>
              <svg className={estilos.trilhoBarra} width="100%" height="12" aria-hidden="true">
                <title>{`${item.rotulo}: ${valor}`}</title>
                {p > 0 ? (
                  <svg
                    width={`${Math.max(p, 0.75)}%`}
                    height="12"
                    overflow="visible"
                    aria-hidden="true"
                  >
                    {negativo ? (
                      <rect
                        x="0"
                        y="0.75"
                        width="100%"
                        height="10.5"
                        rx="4"
                        className={estilos.barraNegativa}
                        style={{ stroke: cor }}
                      />
                    ) : (
                      <>
                        <rect width="100%" height="12" rx="4" style={{ fill: cor }} />
                        <rect width="50%" height="12" style={{ fill: cor }} />
                      </>
                    )}
                  </svg>
                ) : null}
              </svg>
            </li>
          );
        })}
      </ol>

      <details className={estilos.tabela}>
        <summary>Ver em tabela</summary>
        <table>
          <caption className="visualmente-oculto">{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Categoria</th>
              <th scope="col">{rotuloColuna}</th>
            </tr>
          </thead>
          <tbody>
            {itens.map((item) => (
              <tr key={item.chave}>
                <th scope="row">{item.rotulo}</th>
                <td>{formatarCentavos(item.centavos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
