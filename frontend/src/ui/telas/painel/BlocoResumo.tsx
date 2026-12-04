/**
 * Quatro cartoes do periodo (Entradas, Saidas, Saldo, Total investido). Valores SELECIONADOS
 * do cubo de `/analise` (nada e somado aqui); a variacao usa o `comparativo` do payload e so
 * existe sem filtro de categoria/mes em foco.
 */
import { Link } from "react-router";
import { formatarCentavosCompacto } from "../../../nucleo";
import type { Analise } from "../../../nucleo/api/endpoints";
import { rotuloMes, rotuloMesTitulo } from "../../../nucleo/dominio/meses";
import {
  caminhoTransacoesDoPainel,
  type PeriodoPainel,
  periodoDoMesInteiro,
} from "../../../nucleo/dominio/periodo";
import {
  type CartaoSelecionado,
  selecionarCartoes,
  selecionarCategorias,
  selecionarSeries,
} from "../../../nucleo/dominio/selecao";
import {
  formatarPercentualDoTexto,
  type Variacao,
  variacaoPercentual,
} from "../../../nucleo/dominio/variacao";
import { Aviso } from "../../componentes/Aviso";
import { Cartao } from "../../componentes/Cartao";
import { CartaoMetrica, type VariacaoMetrica } from "../../componentes/CartaoMetrica";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { BarrasHorizontais, type ItemBarra } from "../../graficos";
import { useResumo } from "../../hooks";
import {
  type ConsultaCubo,
  type ContextoPainel,
  chaveDaCategoria,
  corDaCategoria,
  idDaChave,
} from "./apoio";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

type CampoComparavel = "entradas" | "saidas" | "saldo";

function tomDaVariacao(v: Variacao, subirEBom: boolean): VariacaoMetrica["tom"] {
  if (v.direcao === "neutro") {
    return "neutra";
  }
  return (v.direcao === "sobe") === subirEBom ? "entrada" : "saida";
}

function variacaoDoCartao(
  analise: Analise,
  campo: CampoComparavel,
  subirEBom: boolean,
  complemento: string,
): VariacaoMetrica | undefined {
  const anterior = analise.comparativo;
  if (anterior === null) {
    return undefined;
  }
  const v = variacaoPercentual(analise.totais[campo], anterior[campo]);
  if (v === null) {
    return undefined;
  }
  return { texto: v.texto, direcao: v.direcao, tom: tomDaVariacao(v, subirEBom), complemento };
}

interface PropsBlocoCartoes {
  readonly cubo: ConsultaCubo;
  /** Cubo com a janela de meses para as sparklines (modo mes: 12 meses; intervalo: o proprio). */
  readonly evolucao: ConsultaCubo;
  readonly ctx: ContextoPainel;
}

function valorOuZero(c: CartaoSelecionado): number {
  return c.aplica ? c.centavos : 0;
}

export function BlocoCartoes({ cubo, evolucao, ctx }: PropsBlocoCartoes) {
  const { filtros, periodo } = ctx;
  if (cubo.isError) {
    return (
      <section className={estilos.bloco} aria-label="Totais do período">
        <ErroComRetentativa
          nivel={2}
          titulo="Não consegui carregar os totais do período"
          mensagem={mensagemDeErro(cubo.error, ctx.offline)}
          tentando={cubo.isFetching}
          onTentarNovamente={() => void cubo.refetch()}
        />
      </section>
    );
  }
  const analise = cubo.data;
  if (analise === undefined) {
    return (
      <section className={estilos.bloco} aria-label="Totais do período" aria-busy="true">
        <div className={estilos.metricas}>
          {["Entradas", "Saídas", "Saldo", "Total investido"].map((rotulo) => (
            <CartaoMetrica key={rotulo} rotulo={rotulo} centavos={0} carregando />
          ))}
        </div>
      </section>
    );
  }

  const cartoes = selecionarCartoes(analise, filtros);
  const series = selecionarSeries(evolucao.data ?? analise, filtros.categoria);
  const filtroCategoria = filtros.categoria !== null;
  const semFiltro = !filtroCategoria && filtros.foco === null;
  const parcial = periodo.modo === "mes" && analise.meses[0]?.parcial === true;
  const complemento = parcial ? "vs período anterior (mês incompleto)" : "vs período anterior";
  const variacao = (campo: CampoComparavel, bom: boolean) =>
    semFiltro ? variacaoDoCartao(analise, campo, bom, complemento) : undefined;
  const vEntradas = variacao("entradas", true);
  const vSaidas = variacao("saidas", false);
  const vSaldo = variacao("saldo", true);
  const comTendencia = (valores: readonly number[]) =>
    valores.length > 0 ? { tendencia: valores } : {};

  const saldoNegativo = cartoes.saldo.aplica && cartoes.saldo.centavos < 0;
  const inv = cartoes.investido;
  const detalheInvestido =
    inv.aplicado === undefined || inv.resgatado === undefined
      ? undefined
      : `Aplicado ${formatarCentavosCompacto(inv.aplicado)} · Resgatado ${formatarCentavosCompacto(inv.resgatado)}`;
  const investidoValor = valorOuZero(inv.cartao);
  const resgateLiquido = inv.cartao.aplica && investidoValor < 0;

  const props = (c: CartaoSelecionado) =>
    c.aplica ? { centavos: c.centavos } : { centavos: 0, naoSeAplica: c.motivo };

  return (
    <section
      className={estilos.bloco}
      aria-label="Totais do período"
      aria-busy={cubo.isFetching && !cubo.isError}
    >
      <div className={estilos.metricas}>
        <CartaoMetrica
          rotulo="Entradas"
          marca="var(--cor-grafico-entrada)"
          {...props(cartoes.entradas)}
          {...comTendencia(filtroCategoria ? [] : series.entradas)}
          {...(vEntradas === undefined ? {} : { variacao: vEntradas })}
        />
        <CartaoMetrica
          rotulo={filtroCategoria ? `Saídas · ${ctx.nome(filtros.categoria)}` : "Saídas"}
          marca={filtroCategoria ? corDaCategoria(filtros.categoria) : "var(--cor-grafico-saida)"}
          negativoComoSaida={false}
          destacado={filtroCategoria}
          {...props(cartoes.saidas)}
          {...comTendencia(filtroCategoria ? series.categoria : series.saidas)}
          {...(vSaidas === undefined ? {} : { variacao: vSaidas })}
        />
        <CartaoMetrica
          rotulo="Saldo"
          marca="var(--cor-texto)"
          {...props(cartoes.saldo)}
          {...comTendencia(filtroCategoria ? [] : series.saldo)}
          {...(saldoNegativo ? { selo: <Selo tom="saida">No vermelho</Selo> } : {})}
          {...(vSaldo === undefined ? {} : { variacao: vSaldo })}
        />
        <CartaoMetrica
          rotulo={resgateLiquido ? "Resgate líquido" : "Total investido"}
          marca="var(--cor-investido)"
          {...props(inv.cartao)}
          {...comTendencia(filtroCategoria || !inv.cartao.aplica ? [] : series.investido)}
          {...(detalheInvestido === undefined ? {} : { detalhe: detalheInvestido })}
        />
      </div>

      {filtroCategoria && cartoes.saidas.aplica && cartoes.saidas.centavos === 0 ? (
        <p className={estilos.nota}>
          Sem gastos de {ctx.nome(filtros.categoria)}{" "}
          {filtros.foco === null && periodo.modo === "intervalo"
            ? "neste período"
            : filtros.foco === null
              ? "neste mês"
              : "no mês em foco"}
          .
        </p>
      ) : null}

      <AvisosDoPeriodo analise={analise} periodo={periodo} transicao={ctx.transicao} />
    </section>
  );
}

function AvisoDuplicatas({
  mes,
  transicao,
}: {
  readonly mes: string;
  readonly transicao: boolean;
}) {
  // So o modo mes: o `/resumo` do mes traz a contagem de possiveis duplicatas.
  const resumo = useResumo(mes);
  const n = resumo.data?.possiveis_duplicatas ?? 0;
  if (n === 0) {
    return null;
  }
  return (
    <Aviso tom="alerta">
      <p>
        {n} {n === 1 ? "possível duplicata" : "possíveis duplicatas"} em {rotuloMes(mes)}: confira
        se o mesmo lançamento não entrou duas vezes.
      </p>
      <Link
        className={estilos.atalho}
        to={caminhoTransacoesDoPainel(periodoDoMesInteiro(mes), SEM_FILTROS, { duplicatas: true })}
        viewTransition={transicao}
      >
        Revisar possíveis duplicatas
      </Link>
    </Aviso>
  );
}

const SEM_FILTROS = { categoria: null, foco: null } as const;

function AvisosDoPeriodo({
  analise,
  periodo,
  transicao,
}: {
  readonly analise: Analise;
  readonly periodo: PeriodoPainel;
  readonly transicao: boolean;
}) {
  const n = analise.sem_categoria.quantidade;
  const semFiltros = SEM_FILTROS;
  const onde = periodo.modo === "mes" ? "neste mês" : "neste período";
  return (
    <div className={estilos.avisos}>
      {n === 0 ? null : (
        <Aviso tom="alerta">
          {/* O total inclui as que a IA ainda vai classificar (na fila): o texto nao promete que
            todas aparecem no atalho de pendentes. */}
          <p>
            {n} {n === 1 ? "transação ainda sem categoria" : "transações ainda sem categoria"}{" "}
            {onde} — parte delas pode ainda estar com a IA.
          </p>
          <p className={estilos.atalhos}>
            <Link
              className={estilos.atalho}
              to={caminhoTransacoesDoPainel(periodo, semFiltros, { estado: "pendente_revisao" })}
              viewTransition={transicao}
            >
              Revisar pendentes
            </Link>
            <Link
              className={estilos.atalho}
              to={caminhoTransacoesDoPainel(periodo, semFiltros)}
              viewTransition={transicao}
            >
              {periodo.modo === "mes" ? "Ver todas do mês" : "Ver todas do período"}
            </Link>
          </p>
        </Aviso>
      )}
      {periodo.modo === "mes" ? <AvisoDuplicatas mes={periodo.mes} transicao={transicao} /> : null}
    </div>
  );
}

interface PropsBlocoGastos {
  readonly cubo: ConsultaCubo;
  readonly ctx: ContextoPainel;
  /** Meta MENSAL por categoria (de `/orcamentos`), so para o mes em foco. */
  readonly metaMensal: (id: number) => number | undefined;
}

function subtituloDosGastos(ctx: ContextoPainel): string {
  const { periodo, filtros } = ctx;
  const escopo =
    filtros.foco !== null
      ? rotuloMesTitulo(filtros.foco)
      : periodo.modo === "mes"
        ? rotuloMesTitulo(periodo.mes)
        : "Período escolhido";
  return `${escopo} · maiores primeiro · clique para filtrar`;
}

/** Gastos por categoria: do periodo (`categorias[]`) ou do mes em foco (celulas). */
export function BlocoGastos({ cubo, ctx, metaMensal }: PropsBlocoGastos) {
  const { filtros } = ctx;
  if (cubo.isError) {
    return (
      <Cartao>
        <ErroComRetentativa
          nivel={2}
          titulo="Não consegui carregar os gastos por categoria"
          mensagem={mensagemDeErro(cubo.error, ctx.offline)}
          tentando={cubo.isFetching}
          onTentarNovamente={() => void cubo.refetch()}
        />
      </Cartao>
    );
  }
  const analise = cubo.data;
  if (analise === undefined) {
    return (
      <Cartao>
        <div className={estilos.esqueletoGrafico} aria-busy="true">
          <p className="visualmente-oculto">Carregando gastos por categoria</p>
          <Skeleton largura="55%" altura="1.4rem" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} largura="100%" altura="2.25rem" />
          ))}
        </div>
      </Cartao>
    );
  }

  const linhas = selecionarCategorias(analise, filtros.foco);
  if (linhas.length === 0) {
    return (
      <Cartao titulo="Gastos por categoria">
        <p className={estilos.nota}>
          Nenhum gasto {filtros.foco === null ? "neste período" : "no mês em foco"}.
        </p>
      </Cartao>
    );
  }
  const metaPeriodo = new Map(analise.orcamentos.map((o) => [o.categoria_id, o.limite_periodo]));
  const itens: ItemBarra[] = linhas.map((l) => {
    const meta =
      l.id === null ? undefined : filtros.foco === null ? metaPeriodo.get(l.id) : metaMensal(l.id);
    const percentual = formatarPercentualDoTexto(l.percentual);
    const lancamentos = `${l.quantidade} lanç.`;
    return {
      chave: chaveDaCategoria(l.id),
      rotulo: l.nome,
      centavos: l.centavos,
      cor: corDaCategoria(l.id),
      detalhe: percentual === null ? lancamentos : `${percentual} · ${lancamentos}`,
      ...(meta === undefined ? {} : { meta }),
      ...(l.id === null ? { selo: "revisar", somenteLeitura: true } : {}),
    };
  });
  return (
    <Cartao>
      <BarrasHorizontais
        titulo="Gastos por categoria"
        descricao={subtituloDosGastos(ctx)}
        itens={itens}
        rotuloColuna="Gasto"
        selecionado={filtros.categoria === null ? null : chaveDaCategoria(filtros.categoria)}
        textoAnuncio={() => ""}
        onAlternar={(chave) => {
          const id = idDaChave(chave);
          if (id !== null) {
            ctx.alternarCategoria(id);
          }
        }}
      />
    </Cartao>
  );
}
