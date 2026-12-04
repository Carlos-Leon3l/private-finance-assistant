/**
 * "O que mudou" (insights deterministicos, texto montado no nucleo a partir do tipo) e
 * "Maiores gastos". Tudo ja calculado pelo backend para o periodo; aqui so se escolhe e mostra.
 */
import { formatarCentavos } from "../../../nucleo";
import {
  limitarInsights,
  MAX_INSIGHTS_VISIVEIS,
  textoDoInsight,
  textoDosRecorrentes,
} from "../../../nucleo/dominio/insights";
import { rotuloData } from "../../../nucleo/dominio/meses";
import { selecionarInsights } from "../../../nucleo/dominio/selecao";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import type { ConsultaCubo, ContextoPainel } from "./apoio";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

const CLASSE_TOM = {
  alerta: estilos.insightAlerta,
  saida: estilos.insightSaida,
  info: estilos.insightInfo,
  bom: estilos.insightBom,
} as const;

/** `"2026-10-05"` -> `"5 out"`. */
function diaEMes(data: string): string {
  return (rotuloData(data) ?? data).split(" ").slice(0, 2).join(" ");
}

export function BlocoInsights({
  cubo,
  ctx,
}: {
  readonly cubo: ConsultaCubo;
  readonly ctx: ContextoPainel;
}) {
  if (cubo.isError) {
    return (
      <Cartao titulo="O que mudou">
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar os destaques"
          mensagem={mensagemDeErro(cubo.error, ctx.offline)}
          tentando={cubo.isFetching}
          onTentarNovamente={() => void cubo.refetch()}
        />
      </Cartao>
    );
  }
  if (cubo.data === undefined) {
    return (
      <Cartao titulo="O que mudou">
        <div className={estilos.esqueletoGrafico} aria-busy="true">
          <p className="visualmente-oculto">Carregando os destaques</p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} largura="100%" altura="3rem" />
          ))}
        </div>
      </Cartao>
    );
  }

  const { insights, maiores } = selecionarInsights(cubo.data, ctx.filtros);
  // Sem filtro de categoria, os recorrentes viram UMA linha-resumo (total mensal do backend).
  const resumo =
    ctx.filtros.categoria === null
      ? textoDosRecorrentes(cubo.data.recorrentes, cubo.data.insights)
      : null;
  const base = resumo === null ? insights : insights.filter((i) => i.tipo !== "recorrente");
  const visiveis = limitarInsights(base)
    .slice(0, resumo === null ? MAX_INSIGHTS_VISIVEIS : MAX_INSIGHTS_VISIVEIS - 1)
    .map((i) => ({ i, texto: textoDoInsight(i, ctx.nome) }))
    .filter((x) => x.texto !== null);
  const linhas = [
    ...visiveis.map(({ i, texto }, k) => ({
      chave: `${i.tipo}-${i.categoria_id ?? ""}-${k}`,
      texto,
    })),
    ...(resumo === null ? [] : [{ chave: "recorrentes", texto: resumo }]),
  ];

  return (
    <Cartao titulo="O que mudou">
      <p className={estilos.subtitulo}>
        Calculado pelo app a partir dos seus lançamentos — sem IA.
      </p>
      <ul className={estilos.insights}>
        {linhas.length === 0 ? (
          <li className={`${estilos.insight} ${estilos.insightBom}`}>
            <span className={estilos.insightIcone} aria-hidden="true">
              ✓
            </span>
            <div>
              <p>Nada fora do normal neste período.</p>
            </div>
          </li>
        ) : (
          linhas.map(({ chave, texto }) =>
            texto === null ? null : (
              <li key={chave} className={`${estilos.insight} ${CLASSE_TOM[texto.tom]}`}>
                <span className={estilos.insightIcone} aria-hidden="true">
                  {texto.icone}
                </span>
                <div>
                  <p>{texto.titulo}</p>
                  {texto.detalhe === undefined ? null : <small>{texto.detalhe}</small>}
                </div>
              </li>
            ),
          )
        )}
      </ul>

      <h3 className={estilos.secao}>Maiores gastos</h3>
      {maiores.length === 0 ? (
        <p className={estilos.nota}>Nenhum gasto neste recorte.</p>
      ) : (
        <ul className={estilos.maiores}>
          {maiores.map((g) => (
            <li key={g.transacao_id}>
              <span className={estilos.dataGasto}>{diaEMes(g.data)}</span>
              <span>
                {g.descricao}
                <span className={estilos.categoriaGasto}>{ctx.nome(g.categoria_id)}</span>
              </span>
              <span className={`${estilos.valorGasto} numero`}>
                {formatarCentavos(g.valor_centavos)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Cartao>
  );
}
