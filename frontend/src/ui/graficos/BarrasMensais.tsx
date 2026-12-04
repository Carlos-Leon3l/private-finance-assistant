import { type MouseEvent, useId, useRef, useState } from "react";
import { formatarCentavos, formatarCentavosCompacto } from "../../nucleo";
import { dominio, idSvg, marcasDoEixo, posicaoNoEixo } from "./escala";
import estilos from "./Graficos.module.css";
import { useFocoItinerante } from "./navegacao";
import { useDimensoes } from "./tamanho";

export interface MesGrafico {
  /** "AAAA-MM" */
  readonly chave: string;
  /** Rotulo curto no eixo, ex.: "jun". */
  readonly rotulo: string;
  /** Rotulo completo (tooltip e tabela), ex.: "junho de 2026". */
  readonly rotuloCompleto: string;
  /**
   * `null` = LACUNA: nao ha extrato desse mes (diferente de "zero"). `saldo` ja vem
   * calculado (o grafico nao faz conta de dinheiro); sem ele, nao ha linha de saldo.
   */
  readonly valores: {
    readonly entradas: number;
    readonly saidas: number;
    readonly saldo?: number;
  } | null;
  /** So no modo `serieUnica`: valor do mes (ex.: gasto da categoria), em centavos. */
  readonly serie?: number;
  /** Nota curta sob o rotulo (ex.: "parcial"); o mes parcial fica mais claro. */
  readonly nota?: string;
}

export interface PropsBarrasMensais {
  readonly titulo: string;
  readonly descricao?: string;
  /** Em ordem cronologica (mais antigo a esquerda). */
  readonly meses: readonly MesGrafico[];
  /** Linha tracejada de meta por mes (centavos). */
  readonly meta?: number;
  /** Troca entradas x saidas por UMA serie (ex.: uma categoria): usa `MesGrafico.serie`. */
  readonly serieUnica?: { readonly rotulo: string; readonly cor: string };
  /** Chave do mes selecionado (`aria-pressed`); os demais esmaecem. */
  readonly selecionado?: string | null;
  /** Presente: cada mes vira botao (clique, Enter, Espaco). Quem usa decide o que filtrar. */
  readonly onAlternar?: (chave: string) => void;
  /** Texto lido por leitor de tela depois de alternar. */
  readonly textoAnuncio?: (mes: MesGrafico, selecionado: boolean) => string;
  /** Opacidade dos meses nao selecionados (padrao 0,55: piso para manter o contraste). */
  readonly esmaecimento?: number;
  /**
   * O grafico ocupa a altura que o cartao lhe der (minimo 260 px), desenhado em pixels reais.
   * O cartao pai precisa ser uma coluna flex que estica o grafico.
   */
  readonly preencher?: boolean;
}

const ESQUERDA = 58;
const DIREITA = 10;
const TOPO = 14;
const BASE = 38;
const ALTURA = 260;
const LARGURA_MIN_MES = 30;
const LARGURA_PADRAO = 640;

function anuncioPadrao(mes: MesGrafico, selecionado: boolean): string {
  return selecionado
    ? `Filtrando por ${mes.rotuloCompleto}`
    : `Filtro de ${mes.rotuloCompleto} removido`;
}

function descricaoDoMes(mes: MesGrafico, unica: PropsBarrasMensais["serieUnica"]): string {
  if (mes.valores === null) {
    return `${mes.rotuloCompleto}: sem extrato`;
  }
  const parcial = mes.nota === undefined ? "" : ` (${mes.nota})`;
  if (unica !== undefined) {
    return `${mes.rotuloCompleto}: ${unica.rotulo} ${formatarCentavos(mes.serie ?? 0)}${parcial}`;
  }
  const saldo =
    mes.valores.saldo === undefined ? "" : `, saldo ${formatarCentavos(mes.valores.saldo)}`;
  return `${mes.rotuloCompleto}: entradas ${formatarCentavos(mes.valores.entradas)}, saídas ${formatarCentavos(mes.valores.saidas)}${saldo}${parcial}`;
}

interface Dica {
  readonly indice: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Entradas x saidas por mes (colunas agrupadas, 1 eixo so), desenhadas em PIXELS REAIS
 * (largura medida por ResizeObserver; sem esticar viewBox). Opcional: linha de saldo, linha
 * tracejada de meta, modo de serie unica e meses clicaveis (botoes com `aria-pressed`;
 * setas movem o foco). Mes sem extrato aparece como LACUNA explicita (hachura + "sem
 * extrato"), nunca como zero. A tabela equivalente fica em <details>.
 */
export function BarrasMensais({
  titulo,
  descricao,
  meses,
  meta,
  serieUnica,
  selecionado = null,
  onAlternar,
  textoAnuncio = anuncioPadrao,
  esmaecimento = 0.55,
  preencher = false,
}: PropsBarrasMensais) {
  const base = idSvg(useId());
  const idHachura = `${base}-hachura`;
  const caixa = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const medidas = useDimensoes(caixa);
  const medida = medidas.largura > 0 ? medidas.largura : LARGURA_PADRAO;
  const altura = preencher ? Math.max(ALTURA, medidas.altura) : ALTURA;
  const [dica, setDica] = useState<Dica | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const interativo = onAlternar !== undefined;
  const n = meses.length;
  const indiceSelecionado = meses.findIndex((m) => m.chave === selecionado);
  const foco = useFocoItinerante(n, Math.max(0, indiceSelecionado), {
    proxima: ["ArrowRight"],
    anterior: ["ArrowLeft"],
  });

  const largura = Math.max(medida, ESQUERDA + DIREITA + n * LARGURA_MIN_MES);
  const alturaUtil = altura - TOPO - BASE;
  const larguraUtil = largura - ESQUERDA - DIREITA;
  const passoMes = n === 0 ? 1 : larguraUtil / n;
  const larguraBarra = Math.min(26, passoMes * (serieUnica === undefined ? 0.3 : 0.5));

  const valoresDoEixo: number[] = [];
  for (const m of meses) {
    if (m.valores === null) {
      continue;
    }
    if (serieUnica === undefined) {
      valoresDoEixo.push(m.valores.entradas, m.valores.saidas);
      if (m.valores.saldo !== undefined) {
        valoresDoEixo.push(m.valores.saldo);
      }
    } else {
      valoresDoEixo.push(m.serie ?? 0);
    }
  }
  if (meta !== undefined) {
    valoresDoEixo.push(meta);
  }
  const d = dominio(valoresDoEixo);
  const marcas = marcasDoEixo(d);
  const y = (valor: number) => TOPO + (alturaUtil * posicaoNoEixo(valor, d)) / 100;
  const y0 = y(0);
  const cx = (i: number) => ESQUERDA + i * passoMes + passoMes / 2;

  const temLacuna = meses.some((m) => m.valores === null);
  const temSaldo = serieUnica === undefined && meses.some((m) => m.valores?.saldo !== undefined);
  const passoRotulo = Math.max(1, Math.ceil(34 / passoMes));

  const alternar = (i: number) => {
    const mes = meses[i];
    if (mes === undefined || mes.valores === null || onAlternar === undefined) {
      return;
    }
    onAlternar(mes.chave);
    setAnuncio(textoAnuncio(mes, selecionado !== mes.chave));
  };

  const mostrarDica = (i: number, evento?: MouseEvent) => {
    const el = area.current;
    if (el === null) {
      return;
    }
    if (evento === undefined) {
      setDica({ indice: i, x: cx(i), y: TOPO });
      return;
    }
    const r = el.getBoundingClientRect();
    setDica({ indice: i, x: evento.clientX - r.left, y: evento.clientY - r.top - 8 });
  };

  // Barra a partir da linha do zero: positivo sobe, negativo desce.
  const barra = (x: number, valor: number, cor: string, parcial: boolean) => {
    if (valor === 0) {
      return null;
    }
    const ponta = y(valor);
    return (
      <rect
        x={x}
        y={Math.min(ponta, y0)}
        width={larguraBarra}
        height={Math.max(Math.abs(y0 - ponta), 1)}
        rx={3}
        fill={cor}
        fillOpacity={parcial ? 0.5 : 1}
        data-sinal={valor < 0 ? "negativo" : "positivo"}
      />
    );
  };

  const segmentosSaldo: Array<Array<{ x: number; y: number; negativo: boolean }>> = [];
  if (temSaldo) {
    let atual: Array<{ x: number; y: number; negativo: boolean }> = [];
    meses.forEach((m, i) => {
      const saldo = m.valores?.saldo;
      if (saldo === undefined) {
        if (atual.length > 0) {
          segmentosSaldo.push(atual);
          atual = [];
        }
        return;
      }
      atual.push({ x: cx(i), y: y(saldo), negativo: saldo < 0 });
    });
    if (atual.length > 0) {
      segmentosSaldo.push(atual);
    }
  }

  const dicaMes = dica === null ? undefined : meses[dica.indice];
  const colunaSerie = serieUnica?.rotulo ?? "";

  return (
    <figure
      className={`${estilos.grafico} ${preencher ? estilos.graficoPreenche : ""}`}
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
        {serieUnica === undefined ? (
          <>
            <li>
              <span className={`${estilos.amostra} ${estilos.amostraEntrada}`} aria-hidden="true" />
              Entradas
            </li>
            <li>
              <span className={`${estilos.amostra} ${estilos.amostraSaida}`} aria-hidden="true" />
              Saídas
            </li>
          </>
        ) : (
          <li>
            <span
              className={estilos.amostra}
              style={{ background: serieUnica.cor }}
              aria-hidden="true"
            />
            {serieUnica.rotulo}
          </li>
        )}
        {temSaldo ? (
          <li>
            <span className={estilos.amostraLinha} aria-hidden="true" />
            Saldo
          </li>
        ) : null}
        {meta === undefined ? null : (
          <li>
            <span className={estilos.amostraMeta} aria-hidden="true" />
            Meta
          </li>
        )}
        {temLacuna ? (
          <li>
            <span className={`${estilos.amostra} ${estilos.amostraLacuna}`} aria-hidden="true" />
            Sem extrato
          </li>
        ) : null}
      </ul>

      <div className={`${estilos.rolagem} ${preencher ? estilos.rolagemPreenche : ""}`} ref={caixa}>
        <div
          className={`${estilos.areaPx} ${preencher ? estilos.areaPreenche : ""}`}
          ref={area}
          style={{ width: largura, height: altura }}
        >
          <svg
            width={largura}
            height={altura}
            viewBox={`0 0 ${largura} ${altura}`}
            className={estilos.svgPx}
            role={interativo ? "group" : undefined}
            aria-label={interativo ? `${titulo}: um botão por mês` : undefined}
            aria-hidden={interativo ? undefined : true}
          >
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

            {marcas.map((m) => {
              const ym = y(m.valor);
              return (
                <g key={m.valor}>
                  {m.valor === 0 ? null : (
                    <line
                      x1={ESQUERDA}
                      x2={largura - DIREITA}
                      y1={ym}
                      y2={ym}
                      className={estilos.grade}
                    />
                  )}
                  <text x={ESQUERDA - 8} y={ym + 4} textAnchor="end" className={estilos.textoEixo}>
                    {formatarCentavosCompacto(m.valor)}
                  </text>
                </g>
              );
            })}
            <line
              x1={ESQUERDA}
              x2={largura - DIREITA}
              y1={y0}
              y2={y0}
              className={estilos.linhaZero}
            />

            {meses.map((mes, i) => {
              const x0 = ESQUERDA + i * passoMes;
              const centro = cx(i);
              const ativo = selecionado === mes.chave;
              const parcial = mes.nota !== undefined;
              const lacuna = mes.valores === null;
              const opacidade = selecionado !== null && !ativo ? esmaecimento : 1;
              const rotulo = descricaoDoMes(mes, serieUnica);
              const mostraRotulo = i % passoRotulo === 0 || ativo;
              const interior = (
                <>
                  <rect
                    className={estilos.alvo}
                    x={x0 + 1}
                    y={TOPO}
                    width={Math.max(passoMes - 2, 1)}
                    height={alturaUtil}
                    rx={6}
                  />
                  <g opacity={opacidade} className={estilos.fadeMes}>
                    {mes.valores === null ? (
                      <rect
                        x={centro - passoMes * 0.4}
                        y={TOPO}
                        width={passoMes * 0.8}
                        height={alturaUtil}
                        rx={4}
                        className={estilos.lacuna}
                        style={{ fill: `url(#${idHachura})` }}
                      />
                    ) : serieUnica === undefined ? (
                      <>
                        {barra(
                          centro - larguraBarra - 1,
                          mes.valores.entradas,
                          "var(--cor-grafico-entrada)",
                          parcial,
                        )}
                        {barra(centro + 1, mes.valores.saidas, "var(--cor-grafico-saida)", parcial)}
                      </>
                    ) : (
                      barra(centro - larguraBarra / 2, mes.serie ?? 0, serieUnica.cor, parcial)
                    )}
                  </g>
                  {mostraRotulo ? (
                    <text
                      x={centro}
                      y={altura - BASE + 16}
                      textAnchor="middle"
                      className={ativo ? estilos.textoEixoAtivo : estilos.textoEixo}
                    >
                      {mes.rotulo}
                    </text>
                  ) : null}
                  {mostraRotulo && (lacuna || parcial) ? (
                    <text
                      x={centro}
                      y={altura - BASE + 29}
                      textAnchor="middle"
                      className={estilos.textoNota}
                    >
                      {lacuna ? "sem extrato" : mes.nota}
                    </text>
                  ) : null}
                  {ativo ? (
                    <rect
                      className={estilos.marcador}
                      x={centro - 10}
                      y={altura - BASE + 21}
                      width={20}
                      height={2.5}
                      rx={1}
                    />
                  ) : null}
                </>
              );
              if (!interativo) {
                return (
                  <g key={mes.chave}>
                    <title>{rotulo}</title>
                    {interior}
                  </g>
                );
              }
              return (
                // biome-ignore lint/a11y/useSemanticElements: dentro de <svg> nao existe <button>; o papel, o foco e o teclado sao tratados aqui.
                <g
                  key={mes.chave}
                  ref={foco.registrar(i)}
                  className={estilos.mes}
                  role="button"
                  tabIndex={i === foco.indice ? 0 : -1}
                  aria-pressed={lacuna ? undefined : ativo}
                  aria-disabled={lacuna ? true : undefined}
                  aria-label={rotulo}
                  data-mes={mes.chave}
                  onClick={() => alternar(i)}
                  onKeyDown={(e) => foco.aoTeclar(e, i, () => alternar(i))}
                  onFocus={() => {
                    foco.setAtual(i);
                    mostrarDica(i);
                  }}
                  onBlur={() => setDica(null)}
                  onMouseLeave={() => setDica(null)}
                  onMouseMove={(e) => mostrarDica(i, e)}
                >
                  {interior}
                </g>
              );
            })}

            {segmentosSaldo.map((pontos) => (
              <g key={`${pontos[0]?.x}`} pointerEvents="none">
                {pontos.length > 1 ? (
                  <polyline
                    points={pontos.map((p) => `${p.x},${p.y}`).join(" ")}
                    fill="none"
                    className={estilos.linhaSaldo}
                  />
                ) : null}
                {pontos.map((p) => (
                  <circle
                    key={p.x}
                    cx={p.x}
                    cy={p.y}
                    r={3.2}
                    className={p.negativo ? estilos.pontoSaldoNegativo : estilos.pontoSaldo}
                  />
                ))}
              </g>
            ))}

            {meta === undefined ? null : (
              <g pointerEvents="none">
                <line
                  x1={ESQUERDA}
                  x2={largura - DIREITA}
                  y1={y(meta)}
                  y2={y(meta)}
                  className={estilos.linhaMeta}
                />
                <rect
                  x={ESQUERDA + 4}
                  y={y(meta) - 19}
                  width={126}
                  height={16}
                  rx={4}
                  className={estilos.fundoRotuloMeta}
                />
                <text x={ESQUERDA + 9} y={y(meta) - 7} className={estilos.textoMeta}>
                  {`meta ${formatarCentavosCompacto(meta)}/mês`}
                </text>
              </g>
            )}
          </svg>

          {dica === null || dicaMes === undefined ? null : (
            <div
              className={estilos.dica}
              style={{ left: dica.x, top: dica.y }}
              aria-hidden="true"
              data-testid="dica-grafico"
            >
              <b>{dicaMes.rotuloCompleto}</b>
              {dicaMes.nota === undefined ? "" : ` · ${dicaMes.nota}`}
              {dicaMes.valores === null ? (
                <>
                  <br />
                  Sem extrato
                </>
              ) : serieUnica === undefined ? (
                <>
                  <br />
                  Entradas {formatarCentavos(dicaMes.valores.entradas)}
                  <br />
                  Saídas {formatarCentavos(dicaMes.valores.saidas)}
                  {dicaMes.valores.saldo === undefined ? null : (
                    <>
                      <br />
                      Saldo {formatarCentavos(dicaMes.valores.saldo)}
                    </>
                  )}
                </>
              ) : (
                <>
                  <br />
                  {serieUnica.rotulo}: {formatarCentavos(dicaMes.serie ?? 0)}
                </>
              )}
            </div>
          )}
        </div>
      </div>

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
              <th scope="col">Mês</th>
              {serieUnica === undefined ? (
                <>
                  <th scope="col">Entradas</th>
                  <th scope="col">Saídas</th>
                  {temSaldo ? <th scope="col">Saldo</th> : null}
                </>
              ) : (
                <th scope="col">{colunaSerie}</th>
              )}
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
                  <td colSpan={serieUnica === undefined ? (temSaldo ? 3 : 2) : 1}>Sem extrato</td>
                ) : serieUnica === undefined ? (
                  <>
                    <td>{formatarCentavos(mes.valores.entradas)}</td>
                    <td>{formatarCentavos(mes.valores.saidas)}</td>
                    {temSaldo ? (
                      <td>
                        {mes.valores.saldo === undefined ? "" : formatarCentavos(mes.valores.saldo)}
                      </td>
                    ) : null}
                  </>
                ) : (
                  <td>{formatarCentavos(mes.serie ?? 0)}</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
