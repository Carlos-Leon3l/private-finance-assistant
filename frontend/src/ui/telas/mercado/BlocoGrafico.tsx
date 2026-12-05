/**
 * Grafico comparativo em base 100 (series e CDI vem prontos de `/mercado/serie`). Trocar o
 * periodo faz UM pedido por periodo (os ja vistos ficam no cache); destacar um ativo nao faz
 * pedido nenhum.
 */
import type { AtivoMercado } from "../../../nucleo/api/endpoints";
import {
  formatarBase100,
  formatarDataMercado,
  formatarDiaMes,
  PERIODOS_MERCADO,
  type PeriodoMercado,
  ROTULOS_PERIODO,
} from "../../../nucleo/mercado";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import { LinhasBase100 } from "../../graficos";
import { useSerieMercado } from "../../hooks";
import estilosPainel from "../painel/Painel.module.css";
import { corDoAtivo, mensagemDeErro } from "./apoio";
import estilos from "./Mercado.module.css";

const BASE_100_E4 = 1_000_000;

export interface PropsBlocoGrafico {
  readonly ativos: readonly AtivoMercado[];
  readonly periodo: PeriodoMercado;
  readonly onPeriodo: (p: PeriodoMercado) => void;
  readonly selecionado: string | null;
  readonly onAlternar: (codigo: string) => void;
  readonly offline: boolean;
}

function SeletorPeriodo({ periodo, onPeriodo }: Pick<PropsBlocoGrafico, "periodo" | "onPeriodo">) {
  return (
    <ul className={estilos.periodos} aria-label="Período do gráfico">
      {PERIODOS_MERCADO.map((p) => (
        <li key={p}>
          <button
            type="button"
            className={estilos.periodo}
            aria-pressed={p === periodo}
            onClick={() => onPeriodo(p)}
          >
            {ROTULOS_PERIODO[p]}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function BlocoGrafico({
  ativos,
  periodo,
  onPeriodo,
  selecionado,
  onAlternar,
  offline,
}: PropsBlocoGrafico) {
  const serie = useSerieMercado(periodo);
  const seletor = <SeletorPeriodo periodo={periodo} onPeriodo={onPeriodo} />;

  if (serie.isError) {
    return (
      <Cartao titulo="Comparativo em base 100" extra={seletor}>
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar o gráfico"
          mensagem={mensagemDeErro(serie.error, offline)}
          tentando={serie.isFetching}
          onTentarNovamente={() => void serie.refetch()}
        />
      </Cartao>
    );
  }
  const dados = serie.data;
  if (dados === undefined) {
    return (
      <Cartao titulo="Comparativo em base 100" extra={seletor}>
        <div className={estilosPainel.esqueletoGrafico} aria-busy="true">
          <span className="visualmente-oculto">Carregando o gráfico</span>
          <Skeleton forma="bloco" largura="100%" altura="16rem" />
        </div>
      </Cartao>
    );
  }

  const indice = new Map(ativos.map((a, i) => [a.codigo, i]));
  const series = dados.series.map((s, i) => ({
    chave: s.codigo,
    rotulo: s.nome ?? s.codigo,
    cor: corDoAtivo(indice.get(s.codigo) ?? i),
    pontos: s.pontos.map((p) => ({ data: p.data, valor: p.valor_e4 })),
  }));
  const temDados = series.some((s) => s.pontos.length >= 2);

  return (
    <Cartao
      titulo="Comparativo em base 100"
      extra={seletor}
      className={estilosPainel.cartaoEvolucao}
    >
      {temDados ? (
        <div aria-busy={serie.isFetching}>
          <LinhasBase100
            titulo={`Ativos e CDI em base 100 · ${ROTULOS_PERIODO[periodo]}`}
            descricao={`Todos começam em 100 em ${formatarDataMercado(dados.inicio)}. Toque num ativo para destacar a linha.`}
            series={series}
            referencia={{
              rotulo: "CDI",
              pontos: dados.cdi.map((p) => ({ data: p.data, valor: p.valor_e4 })),
            }}
            base={BASE_100_E4}
            selecionado={selecionado}
            onAlternar={onAlternar}
            formatarValor={formatarBase100}
            formatarDataCurta={formatarDiaMes}
            formatarData={formatarDataMercado}
          />
        </div>
      ) : (
        <p className={estilosPainel.nota}>
          Sem cotações suficientes neste período. Escolha outro período ou use Atualizar agora.
        </p>
      )}
    </Cartao>
  );
}
