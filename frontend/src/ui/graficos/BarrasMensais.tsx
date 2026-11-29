import { useId } from "react";
import { formatarCentavos, formatarCentavosCompacto } from "../../nucleo";
import { type Dominio, dominio, idSvg, marcasDoEixo, posicaoNoEixo } from "./escala";
import estilos from "./Graficos.module.css";

export interface MesGrafico {
  /** "AAAA-MM" */
  readonly chave: string;
  /** Rotulo curto no eixo, ex.: "jun". */
  readonly rotulo: string;
  /** Rotulo completo (tooltip e tabela), ex.: "junho de 2026". */
  readonly rotuloCompleto: string;
  /** `null` = LACUNA: nao ha extrato desse mes (diferente de "zero"). */
  readonly valores: { readonly entradas: number; readonly saidas: number } | null;
  /** Nota curta sob o rotulo (ex.: "parcial"). */
  readonly nota?: string;
}

export interface PropsBarrasMensais {
  readonly titulo: string;
  readonly descricao?: string;
  /** Em ordem cronologica (mais antigo a esquerda). */
  readonly meses: readonly MesGrafico[];
}

/**
 * Coluna a partir da linha do zero: positivo sobe (ponta arredondada em cima), negativo
 * desce (ponta arredondada embaixo). Zero nao desenha nada.
 */
function Barra({ x, valor, d, cor }: { x: string; valor: number; d: Dominio; cor: string }) {
  if (valor === 0) {
    return null;
  }
  const zero = posicaoNoEixo(0, d);
  const ponta = posicaoNoEixo(valor, d);
  const altura = Math.max(Math.abs(zero - ponta), 0.75);
  const negativo = valor < 0;
  return (
    <svg
      x={x}
      y={`${negativo ? zero : zero - altura}%`}
      width="42%"
      height={`${altura}%`}
      overflow="visible"
      aria-hidden="true"
      data-sinal={negativo ? "negativo" : "positivo"}
    >
      <rect width="100%" height="100%" rx="4" style={{ fill: cor }} />
      <rect y={negativo ? "0" : "50%"} width="100%" height="50%" style={{ fill: cor }} />
    </svg>
  );
}

/**
 * Entradas x saidas por mes (colunas agrupadas, 1 eixo so). Mes sem extrato aparece como
 * LACUNA explicita (hachura + "sem extrato"), nunca como zero. Legenda sempre presente;
 * a tabela equivalente fica em <details> (o desenho e aria-hidden).
 */
export function BarrasMensais({ titulo, descricao, meses }: PropsBarrasMensais) {
  const base = idSvg(useId());
  const idHachura = `${base}-hachura`;
  const d = dominio(
    meses.flatMap((m) => (m.valores === null ? [] : [m.valores.entradas, m.valores.saidas])),
  );
  const marcas = marcasDoEixo(d);
  const zero = posicaoNoEixo(0, d);
  const temLacuna = meses.some((m) => m.valores === null);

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

      <ul className={estilos.chaves} aria-label="Legenda">
        <li>
          <span className={`${estilos.amostra} ${estilos.amostraEntrada}`} aria-hidden="true" />
          Entradas
        </li>
        <li>
          <span className={`${estilos.amostra} ${estilos.amostraSaida}`} aria-hidden="true" />
          Saídas
        </li>
        {temLacuna ? (
          <li>
            <span className={`${estilos.amostra} ${estilos.amostraLacuna}`} aria-hidden="true" />
            Sem extrato
          </li>
        ) : null}
      </ul>

      <div className={estilos.plano} aria-hidden="true">
        <svg width="0" height="0" className={estilos.defs} aria-hidden="true">
          <defs>
            <pattern
              id={idHachura}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line x1="0" y1="0" x2="0" y2="6" className={estilos.linhaHachura} />
            </pattern>
          </defs>
        </svg>
        <div className={estilos.eixoY}>
          {marcas.map((m) => (
            <span key={m.valor} className="numero" style={{ top: `${m.posicao}%` }}>
              {formatarCentavosCompacto(m.valor)}
            </span>
          ))}
        </div>
        <div className={estilos.rolagem}>
          <div className={estilos.colunas}>
            {meses.map((mes) => (
              <div key={mes.chave} className={estilos.coluna}>
                <div className={estilos.area}>
                  <svg width="100%" height="100%" className={estilos.barras}>
                    <title>
                      {mes.valores === null
                        ? `${mes.rotuloCompleto}: sem extrato`
                        : `${mes.rotuloCompleto}: entradas ${formatarCentavos(mes.valores.entradas)}, saídas ${formatarCentavos(mes.valores.saidas)}`}
                    </title>
                    {marcas
                      .filter((m) => m.valor !== 0)
                      .map((m) => (
                        <line
                          key={m.valor}
                          x1="0"
                          x2="100%"
                          y1={`${m.posicao}%`}
                          y2={`${m.posicao}%`}
                          className={estilos.grade}
                        />
                      ))}
                    {mes.valores === null ? (
                      <rect
                        x="6%"
                        y="0"
                        width="88%"
                        height="100%"
                        rx="4"
                        className={estilos.lacuna}
                        style={{ fill: `url(#${idHachura})` }}
                      />
                    ) : (
                      <>
                        <Barra
                          x="6%"
                          valor={mes.valores.entradas}
                          d={d}
                          cor="var(--cor-grafico-entrada)"
                        />
                        <Barra
                          x="52%"
                          valor={mes.valores.saidas}
                          d={d}
                          cor="var(--cor-grafico-saida)"
                        />
                      </>
                    )}
                    <line
                      x1="0"
                      x2="100%"
                      y1={`${zero}%`}
                      y2={`${zero}%`}
                      className={estilos.linhaZero}
                    />
                  </svg>
                </div>
                <span className={estilos.rotuloMes}>{mes.rotulo}</span>
                <span className={estilos.notaMes}>
                  {mes.valores === null ? "sem extrato" : (mes.nota ?? "")}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <details className={estilos.tabela}>
        <summary>Ver em tabela</summary>
        <table>
          <caption className="visualmente-oculto">{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Mês</th>
              <th scope="col">Entradas</th>
              <th scope="col">Saídas</th>
            </tr>
          </thead>
          <tbody>
            {meses.map((mes) => (
              <tr key={mes.chave}>
                <th scope="row">
                  {mes.rotuloCompleto}
                  {mes.nota === undefined ? null : ` (${mes.nota})`}
                </th>
                {mes.valores === null ? (
                  <td colSpan={2}>Sem extrato</td>
                ) : (
                  <>
                    <td>{formatarCentavos(mes.valores.entradas)}</td>
                    <td>{formatarCentavos(mes.valores.saidas)}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
