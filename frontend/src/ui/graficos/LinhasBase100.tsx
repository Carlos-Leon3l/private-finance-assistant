import { type MouseEvent, useId, useRef, useState } from "react";
import { idSvg } from "./escala";
import estilos from "./Graficos.module.css";
import { useFocoItinerante } from "./navegacao";
import { useDimensoes } from "./tamanho";

export interface PontoLinha {
  /** "AAAA-MM-DD" */
  readonly data: string;
  /** Inteiro da API (ex.: base 100 em e4). So vira POSICAO aqui; o texto vem de `formatarValor`. */
  readonly valor: number;
}

export interface SerieLinha {
  readonly chave: string;
  readonly rotulo: string;
  /** Token CSS, ex.: "var(--cor-serie-1)". */
  readonly cor: string;
  /** Em ordem cronologica. Menos de 2 pontos = "sem dados" (nao desenha). */
  readonly pontos: readonly PontoLinha[];
}

export interface PropsLinhasBase100 {
  readonly titulo: string;
  readonly descricao?: string;
  readonly series: readonly SerieLinha[];
  /** Linha tracejada de referencia (ex.: CDI acumulado). Nao e selecionavel. */
  readonly referencia?: { readonly rotulo: string; readonly pontos: readonly PontoLinha[] };
  /** Valor da linha de base (ex.: 100 em e4 = 1000000), desenhada como o "zero". */
  readonly base?: number;
  /** Chave da serie destacada (`aria-pressed`); as demais esmaecem. */
  readonly selecionado?: string | null;
  /** Presente: cada serie da legenda vira botao (filtro cruzado). */
  readonly onAlternar?: (chave: string) => void;
  readonly formatarValor: (valor: number) => string;
  /** Rotulo curto do eixo X (ex.: "04/12"). */
  readonly formatarDataCurta: (data: string) => string;
  /** Rotulo completo (dica e tabela), ex.: "04/12/2026". */
  readonly formatarData: (data: string) => string;
}

const ESQUERDA = 52;
const DIREITA = 12;
const TOPO = 14;
const BASE = 28;
const ALTURA = 260;
const LARGURA_PADRAO = 640;

interface Dica {
  readonly indice: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Linhas comparativas em base 100 (RF-07), desenhadas em pixels reais. Cada serie e uma
 * linha com cor da paleta; a referencia e tracejada e neutra. A legenda e o controle: um
 * botao por serie (`aria-pressed`, setas movem o foco) destaca a linha e esmaece as outras.
 * Passar o mouse mostra os valores do dia (decorativo: a tabela em <details> tem o mesmo).
 */
export function LinhasBase100({
  titulo,
  descricao,
  series,
  referencia,
  base,
  selecionado = null,
  onAlternar,
  formatarValor,
  formatarDataCurta,
  formatarData,
}: PropsLinhasBase100) {
  const id = idSvg(useId());
  const caixa = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const medidas = useDimensoes(caixa);
  const largura = medidas.largura > 0 ? medidas.largura : LARGURA_PADRAO;
  const altura = ALTURA;
  const [dica, setDica] = useState<Dica | null>(null);
  const interativo = onAlternar !== undefined;
  const indiceSel = series.findIndex((s) => s.chave === selecionado);
  const foco = useFocoItinerante(series.length, Math.max(0, indiceSel), {
    proxima: ["ArrowRight", "ArrowDown"],
    anterior: ["ArrowLeft", "ArrowUp"],
  });

  const desenhaveis = series.filter((s) => s.pontos.length >= 2);
  const ref = referencia !== undefined && referencia.pontos.length >= 2 ? referencia : undefined;

  // Eixo X: todas as datas (uniao ordenada); cada data e uma posicao.
  const datas = [
    ...new Set([
      ...desenhaveis.flatMap((s) => s.pontos.map((p) => p.data)),
      ...(ref?.pontos.map((p) => p.data) ?? []),
    ]),
  ].sort();
  const posicao = new Map(datas.map((d, i) => [d, i]));

  const valores = [
    ...desenhaveis.flatMap((s) => s.pontos.map((p) => p.valor)),
    ...(ref?.pontos.map((p) => p.valor) ?? []),
    ...(base === undefined ? [] : [base]),
  ].filter((v) => Number.isFinite(v));
  const minimo = valores.length === 0 ? 0 : Math.min(...valores);
  const maximo = valores.length === 0 ? 1 : Math.max(...valores);
  const folga = (maximo - minimo || Math.abs(maximo) || 1) * 0.06;
  const baixo = minimo - folga;
  const alto = maximo + folga;

  const larguraUtil = largura - ESQUERDA - DIREITA;
  const alturaUtil = altura - TOPO - BASE;
  const x = (i: number) =>
    datas.length <= 1
      ? ESQUERDA + larguraUtil / 2
      : ESQUERDA + (i * larguraUtil) / (datas.length - 1);
  const y = (v: number) => TOPO + ((alto - v) / (alto - baixo)) * alturaUtil;

  const marcas = [...new Set([maximo, (maximo + minimo) / 2, minimo].map((v) => Math.round(v)))];
  const caminho = (pontos: readonly PontoLinha[]) =>
    pontos
      .map((p) => `${x(posicao.get(p.data) ?? 0).toFixed(1)},${y(p.valor).toFixed(1)}`)
      .join(" ");

  const nRotulos = Math.max(2, Math.min(6, Math.floor(larguraUtil / 90)));
  const indicesRotulo =
    datas.length === 0
      ? []
      : [
          ...new Set(
            Array.from({ length: nRotulos }, (_, k) =>
              Math.round((k * (datas.length - 1)) / (nRotulos - 1)),
            ),
          ),
        ];

  const mostrarDica = (evento: MouseEvent<SVGRectElement>) => {
    const el = area.current;
    if (el === null || datas.length === 0) {
      return;
    }
    const r = el.getBoundingClientRect();
    const px = evento.clientX - r.left;
    const passo = datas.length <= 1 ? 1 : larguraUtil / (datas.length - 1);
    const indice = Math.max(0, Math.min(datas.length - 1, Math.round((px - ESQUERDA) / passo)));
    setDica({ indice, x: x(indice), y: evento.clientY - r.top - 8 });
  };

  const valorEm = (pontos: readonly PontoLinha[], data: string) =>
    pontos.find((p) => p.data === data)?.valor;
  const dataDica = dica === null ? undefined : datas[dica.indice];

  return (
    <figure
      className={estilos.grafico}
      aria-labelledby={`${id}-titulo`}
      aria-describedby={descricao === undefined ? undefined : `${id}-descricao`}
    >
      <figcaption className={estilos.legenda}>
        <span id={`${id}-titulo`} className={estilos.titulo}>
          {titulo}
        </span>
        {descricao === undefined ? null : (
          <span id={`${id}-descricao`} className={estilos.descricao}>
            {descricao}
          </span>
        )}
      </figcaption>

      <ul className={estilos.chaves} aria-label="Legenda">
        {series.map((s, i) => {
          const semDados = s.pontos.length < 2;
          const ativo = selecionado === s.chave;
          const conteudo = (
            <>
              <span
                className={estilos.amostraSerie}
                style={{ background: s.cor }}
                aria-hidden="true"
              />
              {s.rotulo}
              {semDados ? <span className={estilos.semDadosSerie}> (sem dados)</span> : null}
            </>
          );
          return (
            <li key={s.chave}>
              {interativo ? (
                <button
                  type="button"
                  ref={foco.registrar(i)}
                  className={estilos.botaoSerie}
                  aria-pressed={ativo}
                  tabIndex={i === foco.indice ? 0 : -1}
                  onClick={() => onAlternar(s.chave)}
                  onKeyDown={(e) => foco.aoTeclar(e, i, null)}
                  onFocus={() => foco.setAtual(i)}
                >
                  {conteudo}
                </button>
              ) : (
                conteudo
              )}
            </li>
          );
        })}
        {ref === undefined ? null : (
          <li>
            <span className={estilos.amostraReferencia} aria-hidden="true" />
            {ref.rotulo} (referência)
          </li>
        )}
      </ul>

      <div className={estilos.rolagem} ref={caixa}>
        <div className={estilos.areaPx} ref={area} style={{ width: largura, height: altura }}>
          <svg
            width={largura}
            height={altura}
            viewBox={`0 0 ${largura} ${altura}`}
            className={estilos.svgPx}
            aria-hidden="true"
            focusable="false"
          >
            {marcas.map((v) => (
              <g key={v}>
                <line
                  x1={ESQUERDA}
                  x2={largura - DIREITA}
                  y1={y(v)}
                  y2={y(v)}
                  className={estilos.grade}
                />
                <text x={ESQUERDA - 8} y={y(v) + 4} textAnchor="end" className={estilos.textoEixo}>
                  {formatarValor(v)}
                </text>
              </g>
            ))}
            {base === undefined ? null : (
              <line
                x1={ESQUERDA}
                x2={largura - DIREITA}
                y1={y(base)}
                y2={y(base)}
                className={estilos.linhaZero}
              />
            )}
            {indicesRotulo.map((i) => {
              const d = datas[i];
              return d === undefined ? null : (
                <text
                  key={d}
                  x={x(i)}
                  y={altura - BASE + 18}
                  textAnchor={i === 0 ? "start" : i === datas.length - 1 ? "end" : "middle"}
                  className={estilos.textoEixo}
                >
                  {formatarDataCurta(d)}
                </text>
              );
            })}
            {ref === undefined ? null : (
              <polyline
                points={caminho(ref.pontos)}
                fill="none"
                className={estilos.linhaReferencia}
              />
            )}
            {desenhaveis.map((s) => {
              const ativo = selecionado === s.chave;
              const esmaecida = selecionado !== null && !ativo;
              return (
                <polyline
                  key={s.chave}
                  points={caminho(s.pontos)}
                  fill="none"
                  stroke={s.cor}
                  data-serie={s.chave}
                  data-destaque={ativo ? "sim" : undefined}
                  className={`${estilos.linhaSerie} ${ativo ? estilos.linhaSerieAtiva : ""}`}
                  opacity={esmaecida ? 0.3 : 1}
                />
              );
            })}
            {dica === null ? null : (
              <line
                x1={dica.x}
                x2={dica.x}
                y1={TOPO}
                y2={altura - BASE}
                className={estilos.linhaZero}
              />
            )}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: dica so de mouse e decorativa; legenda e tabela dao o mesmo por teclado. */}
            <rect
              x={ESQUERDA}
              y={TOPO}
              width={Math.max(larguraUtil, 1)}
              height={alturaUtil}
              fill="transparent"
              onMouseMove={mostrarDica}
              onMouseLeave={() => setDica(null)}
            />
          </svg>

          {dica === null || dataDica === undefined ? null : (
            <div
              className={estilos.dica}
              style={{ left: dica.x, top: dica.y }}
              aria-hidden="true"
              data-testid="dica-grafico"
            >
              <b>{formatarData(dataDica)}</b>
              {desenhaveis.map((s) => {
                const v = valorEm(s.pontos, dataDica);
                return v === undefined ? null : (
                  <span key={s.chave}>
                    <br />
                    {s.rotulo}: {formatarValor(v)}
                  </span>
                );
              })}
              {ref === undefined || valorEm(ref.pontos, dataDica) === undefined ? null : (
                <>
                  <br />
                  {ref.rotulo}: {formatarValor(valorEm(ref.pontos, dataDica) ?? 0)}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <details className={estilos.tabela}>
        <summary>Ver em tabela</summary>
        <table>
          <caption className="visualmente-oculto">{titulo}</caption>
          <thead>
            <tr>
              <th scope="col">Série</th>
              <th scope="col">Início</th>
              <th scope="col">Fim</th>
            </tr>
          </thead>
          <tbody>
            {[...series, ...(ref === undefined ? [] : [{ chave: "_ref", ...ref }])].map((s) => {
              const primeiro = s.pontos[0];
              const ultimo = s.pontos[s.pontos.length - 1];
              return (
                <tr key={s.chave}>
                  <th scope="row">{s.rotulo}</th>
                  {s.pontos.length < 2 || primeiro === undefined || ultimo === undefined ? (
                    <td colSpan={2}>Sem dados no período</td>
                  ) : (
                    <>
                      <td>
                        {formatarValor(primeiro.valor)} em {formatarData(primeiro.data)}
                      </td>
                      <td>
                        {formatarValor(ultimo.valor)} em {formatarData(ultimo.data)}
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
