import { useId, useState } from "react";
import { formatarCentavos } from "../../nucleo";
import { idSvg, percentual } from "./escala";
import estilos from "./Graficos.module.css";
import { useFocoItinerante } from "./navegacao";

export interface ItemBarra {
  readonly chave: string;
  readonly rotulo: string;
  /**
   * Centavos inteiros (ex.: total gasto na categoria). Negativo (estorno maior que o gasto)
   * vira barra so contornada, com o rotulo "negativo" e o valor com sinal.
   */
  readonly centavos: number;
  /** Cor propria da barra (token CSS, ex.: "var(--cor-serie-3)"); padrao: `cor` do grafico. */
  readonly cor?: string;
  /** Meta do periodo (centavos): marcador vertical na trilha; entra na escala. */
  readonly meta?: number;
  /** Linha de apoio sob o valor, ex.: "32% · 14 lanç." (pronta, sem conta aqui). */
  readonly detalhe?: string;
  /** Selo curto ao lado do nome, ex.: "revisar". */
  readonly selo?: string;
  /** Linha so de leitura (nao vira botao) mesmo com `onAlternar`, ex.: "Sem categoria". */
  readonly somenteLeitura?: boolean;
}

export interface PropsBarrasHorizontais {
  readonly titulo: string;
  readonly descricao?: string;
  readonly itens: readonly ItemBarra[];
  /** Cor das barras sem cor propria. Padrao: serie 1 (terracota). */
  readonly cor?: string;
  readonly rotuloColuna?: string;
  /** Chave do item selecionado (`aria-pressed`); os demais esmaecem. */
  readonly selecionado?: string | null;
  /** Presente: cada linha vira botao (clique, Enter, Espaco). Quem usa decide o filtro. */
  readonly onAlternar?: (chave: string) => void;
  /** Texto lido por leitor de tela depois de alternar. */
  readonly textoAnuncio?: (item: ItemBarra, selecionado: boolean) => string;
}

function anuncioPadrao(item: ItemBarra, selecionado: boolean): string {
  return selecionado ? `Filtrando por ${item.rotulo}` : `Filtro de ${item.rotulo} removido`;
}

/**
 * Ranking em barras horizontais com rotulos diretos (nome em cima, valor na ponta).
 * Opcional: marcador de meta, cor por item e linhas-botao (`aria-pressed`, setas movem o
 * foco, outras linhas esmaecem). Tabela equivalente em <details>.
 */
export function BarrasHorizontais({
  titulo,
  descricao,
  itens,
  cor = "var(--cor-serie-1)",
  rotuloColuna = "Valor",
  selecionado = null,
  onAlternar,
  textoAnuncio = anuncioPadrao,
}: PropsBarrasHorizontais) {
  const base = idSvg(useId());
  const [anuncio, setAnuncio] = useState("");
  const interativo = onAlternar !== undefined;
  const n = itens.length;
  const foco = useFocoItinerante(
    n,
    Math.max(
      0,
      itens.findIndex((i) => i.chave === selecionado),
    ),
    {
      proxima: ["ArrowDown", "ArrowRight"],
      anterior: ["ArrowUp", "ArrowLeft"],
    },
  );
  const maximo = Math.max(0, ...itens.map((i) => Math.max(Math.abs(i.centavos), i.meta ?? 0)));
  const temMeta = itens.some((i) => i.meta !== undefined);

  const alternar = (item: ItemBarra) => {
    onAlternar?.(item.chave);
    setAnuncio(textoAnuncio(item, selecionado !== item.chave));
  };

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

      {temMeta ? (
        <ul className={estilos.chaves} aria-label="Legenda">
          <li>
            <span className={estilos.amostraMetaVertical} aria-hidden="true" />
            Meta do período
          </li>
        </ul>
      ) : null}

      <ol className={estilos.ranking}>
        {itens.map((item, i) => {
          const p = Math.abs(percentual(item.centavos, maximo));
          const pMeta = item.meta === undefined ? null : percentual(item.meta, maximo);
          const negativo = item.centavos < 0;
          const valor = formatarCentavos(item.centavos);
          const corItem = item.cor ?? cor;
          const esmaecido = selecionado !== null && selecionado !== item.chave;
          const interior = (
            <>
              <span className={estilos.rotuloRanking}>
                {item.cor === undefined ? null : (
                  <span
                    className={estilos.pontoCategoria}
                    style={{ background: item.cor }}
                    aria-hidden="true"
                  />
                )}
                <span>
                  {item.rotulo}
                  {negativo ? <span className={estilos.marcaNegativo}> · negativo</span> : null}
                </span>
                {item.selo === undefined ? null : (
                  <span className={estilos.seloPendente}>{item.selo}</span>
                )}
              </span>
              <span className={`${estilos.valorRanking} numero`}>
                {valor}
                {item.detalhe === undefined ? null : (
                  <small className={estilos.detalheRanking}>{item.detalhe}</small>
                )}
              </span>
              <svg
                className={estilos.trilhoBarra}
                width="100%"
                height="12"
                aria-hidden="true"
                focusable="false"
              >
                {interativo ? null : <title>{`${item.rotulo}: ${valor}`}</title>}
                <rect width="100%" height="12" rx="6" className={estilos.fundoTrilho} />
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
                        style={{ stroke: corItem }}
                      />
                    ) : (
                      <>
                        <rect width="100%" height="12" rx="6" style={{ fill: corItem }} />
                        <rect width="50%" height="12" style={{ fill: corItem }} />
                      </>
                    )}
                  </svg>
                ) : null}
                {pMeta === null ? null : (
                  <line
                    x1={`${pMeta}%`}
                    x2={`${pMeta}%`}
                    y1="-3"
                    y2="15"
                    className={estilos.marcaMeta}
                  />
                )}
              </svg>
            </>
          );

          if (!interativo || item.somenteLeitura === true) {
            return (
              <li key={item.chave} className={estilos.linhaRanking}>
                {interior}
              </li>
            );
          }
          const detalhes = [
            item.detalhe,
            item.meta === undefined ? undefined : `meta ${formatarCentavos(item.meta)}`,
            item.selo,
          ].filter((t): t is string => t !== undefined);
          return (
            <li key={item.chave}>
              <button
                type="button"
                ref={foco.registrar(i)}
                className={`${estilos.itemRanking} ${esmaecido ? estilos.esmaecido : ""}`}
                aria-pressed={selecionado === item.chave}
                aria-label={`${item.rotulo}: ${valor}${negativo ? " (negativo)" : ""}${detalhes.length === 0 ? "" : `, ${detalhes.join(", ")}`}`}
                tabIndex={i === foco.indice ? 0 : -1}
                onClick={() => alternar(item)}
                onKeyDown={(e) => foco.aoTeclar(e, i, null)}
                onFocus={() => foco.setAtual(i)}
              >
                {interior}
              </button>
            </li>
          );
        })}
      </ol>

      {interativo ? (
        <p className="visualmente-oculto" role="status">
          {anuncio}
        </p>
      ) : null}

      <details className={estilos.tabela}>
        <summary>Ver em tabela</summary>
        <table>
          <caption className="visualmente-oculto">{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Categoria</th>
              <th scope="col">{rotuloColuna}</th>
              {temMeta ? <th scope="col">Meta</th> : null}
            </tr>
          </thead>
          <tbody>
            {itens.map((item) => (
              <tr key={item.chave}>
                <th scope="row">{item.rotulo}</th>
                <td>{formatarCentavos(item.centavos)}</td>
                {temMeta ? (
                  <td>{item.meta === undefined ? "" : formatarCentavos(item.meta)}</td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
