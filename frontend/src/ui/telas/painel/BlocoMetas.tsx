/**
 * Metas do periodo: situacao, percentual, gasto e limite saem prontos de `orcamentos[]` do
 * `/analise` (o backend ja proporcionou o limite aos meses do periodo). Clicar numa meta
 * alterna o filtro de categoria.
 */
import { Link } from "react-router";
import { formatarCentavos } from "../../../nucleo";
import { selecionarMetas } from "../../../nucleo/dominio/selecao";
import { formatarPercentualDoTexto, fracaoDoPercentual } from "../../../nucleo/dominio/variacao";
import { BarraProgresso } from "../../componentes/BarraProgresso";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import type { ConsultaCubo, ContextoPainel } from "./apoio";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

/** "restam R$ X" (dentro da meta) ou "R$ X acima" (passou); o valor vem pronto do backend. */
function textoDoRestante(restante: number): string {
  return restante >= 0
    ? `restam ${formatarCentavos(restante)}`
    : `${formatarCentavos(Math.abs(restante))} acima`;
}

function Titulo({ ctx }: { readonly ctx: ContextoPainel }) {
  return (
    <div className={estilos.tituloComAcao}>
      <p className={estilos.subtitulo}>
        {ctx.periodo.modo === "mes"
          ? "Limite mensal por categoria"
          : "Limite proporcional ao período"}
      </p>
      <Link className={estilos.atalho} to="/categorias" viewTransition={ctx.transicao}>
        Editar metas
      </Link>
    </div>
  );
}

export function BlocoMetas({
  cubo,
  ctx,
}: {
  readonly cubo: ConsultaCubo;
  readonly ctx: ContextoPainel;
}) {
  const { filtros } = ctx;
  if (cubo.isError) {
    return (
      <Cartao titulo="Metas do período">
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar as metas"
          mensagem={mensagemDeErro(cubo.error, ctx.offline)}
          tentando={cubo.isFetching}
          onTentarNovamente={() => void cubo.refetch()}
        />
      </Cartao>
    );
  }
  if (cubo.data === undefined) {
    return (
      <Cartao titulo="Metas do período">
        <div className={estilos.esqueletoGrafico} aria-busy="true">
          <p className="visualmente-oculto">Carregando as metas</p>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} largura="100%" altura="3rem" />
          ))}
        </div>
      </Cartao>
    );
  }
  const metas = selecionarMetas(cubo.data);
  return (
    <Cartao titulo="Metas do período">
      <Titulo ctx={ctx} />
      {metas.length === 0 ? (
        <p className={estilos.nota}>
          Nenhuma meta definida. Em Categorias, defina um limite mensal para acompanhar aqui.
        </p>
      ) : (
        <ul className={estilos.listaMetas}>
          {metas.map((m) => {
            const pressionado = filtros.categoria === m.categoria_id;
            return (
              <li key={m.categoria_id}>
                <BarraProgresso
                  rotulo={ctx.nome(m.categoria_id)}
                  fracao={fracaoDoPercentual(m.percentual)}
                  tom={m.situacao}
                  textoPercentual={formatarPercentualDoTexto(m.percentual) ?? "—"}
                  textoEsquerda={`${formatarCentavos(m.gasto)} de ${formatarCentavos(m.limite_periodo)}`}
                  textoDireita={textoDoRestante(m.restante_centavos)}
                  pressionado={pressionado}
                  esmaecido={filtros.categoria !== null && !pressionado}
                  onAlternar={() => ctx.alternarCategoria(m.categoria_id)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {filtros.foco !== null && metas.length > 0 ? (
        <p className={estilos.nota}>As metas consideram o período inteiro, não só o mês em foco.</p>
      ) : null}
    </Cartao>
  );
}
