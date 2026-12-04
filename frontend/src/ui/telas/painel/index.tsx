/**
 * Painel interativo (RF-05). Periodo: `?mes=AAAA-MM` (padrao, o seletor de mes de sempre) ou
 * `?de&ate` (calendario). Filtros cruzados: `?categoria=ID` e `?foco=AAAA-MM`. TODOS os numeros
 * vem de `/analise` (cubo mes x categoria calculado no backend): o front so SELECIONA.
 *
 * Requisicoes: uma de `/analise` por periodo. No modo mes ha uma segunda, da janela de ate 12
 * meses que termina no mes (a evolucao e a serie da categoria precisam dos meses vizinhos; as
 * metas/insights/comparativo do MES vem do pedido do proprio mes). Clicar em categoria, meta ou
 * mes em foco NAO faz requisicao: so muda a selecao sobre o payload ja carregado.
 */
import { type ReactNode, useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { DataCivil, Mes } from "../../../nucleo";
import type { Analise } from "../../../nucleo/api/endpoints";
import {
  ehMesValido,
  ordenarMaisRecentes,
  plural,
  rotuloData,
  rotuloMes,
  rotuloMesTitulo,
  type SituacaoMes,
  situacaoDoMes,
} from "../../../nucleo/dominio/meses";
import {
  atalhosDePeriodo,
  caminhoTransacoesDoPainel,
  type FiltrosPainel,
  janelaDaEvolucao,
  lerPedidoPainel,
  limitesDoHistorico,
  type PedidoPainel,
  type PeriodoPainel,
  type PeriodoResolvido,
  periodoDoMesInteiro,
  resolverFiltros,
  resolverPeriodo,
  serializarPainel,
} from "../../../nucleo/dominio/periodo";
import { selecionarQuantidade } from "../../../nucleo/dominio/selecao";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import estilosBotao from "../../componentes/Botao.module.css";
import { BotaoCalendario } from "../../componentes/BotaoCalendario";
import { Seletor } from "../../componentes/Campo";
import { ChipsFiltro } from "../../componentes/ChipsFiltro";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { useAnalise, useCategorias, useMeses, useOrcamentos } from "../../hooks";
import type { ContextoPainel } from "./apoio";
import { BlocoEvolucao } from "./BlocoEvolucao";
import { BlocoInsights } from "./BlocoInsights";
import { BlocoMetas } from "./BlocoMetas";
import { BlocoPrimeirosPassos } from "./BlocoPrimeirosPassos";
import { BlocoCartoes, BlocoGastos } from "./BlocoResumo";
import { anuncioDeFiltros, mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

/** Hoje no fuso do usuario, como data civil (so para saber o mes "em andamento"). */
function hoje(): DataCivil {
  const agora = new Date();
  return { ano: agora.getFullYear(), mes: agora.getMonth() + 1, dia: agora.getDate() };
}

function Cabecalho({ children, extra }: { children?: ReactNode; extra?: ReactNode }) {
  return (
    <header className={estilos.cabecalho}>
      <div className={estilos.titulos}>
        <h1>Painel</h1>
        {children}
      </div>
      {extra}
    </header>
  );
}

function Carregando() {
  return (
    <div className={estilos.pagina} aria-busy="true">
      <Cabecalho>
        <Skeleton largura="11rem" altura="1.5rem" />
      </Cabecalho>
      <p className="visualmente-oculto" role="status">
        Carregando o painel
      </p>
      <div className={estilos.metricas} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={estilos.esqueletoCartao}>
            <Skeleton largura="40%" altura="1rem" />
            <Skeleton largura="70%" altura="2rem" />
          </div>
        ))}
      </div>
      <div className={estilos.grade} aria-hidden="true">
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
      </div>
    </div>
  );
}

function notasDoMes({ emAndamento, inicioHistorico, fimHistorico, periodo }: SituacaoMes) {
  const notas: string[] = [];
  if (periodo.parcial && periodo.texto !== null) {
    notas.push(`Mês parcial: ${periodo.texto}.`);
  }
  if (emAndamento) {
    notas.push("O mês ainda não acabou: os totais mudam a cada novo extrato.");
  }
  if (inicioHistorico && fimHistorico) {
    notas.push("É o único mês importado e pode estar incompleto.");
  } else if (inicioHistorico) {
    notas.push("Meses anteriores não foram importados; este pode estar incompleto.");
  } else if (fimHistorico) {
    notas.push("Meses seguintes ainda não foram importados; este pode estar incompleto.");
  }
  return notas;
}

function SituacaoDoMes({ situacao }: { situacao: SituacaoMes }) {
  const { emAndamento, inicioHistorico, fimHistorico } = situacao;
  const notas = notasDoMes(situacao);
  const temSelo = emAndamento || inicioHistorico || fimHistorico;
  if (!temSelo && notas.length === 0) {
    return null;
  }
  return (
    <div className={estilos.situacao}>
      {temSelo ? (
        <ul className={estilos.selos} aria-label="Situação do mês">
          {emAndamento ? (
            <li>
              <Selo tom="alerta" icone="info">
                Mês em andamento
              </Selo>
            </li>
          ) : null}
          {inicioHistorico ? (
            <li>
              <Selo tom="neutro">Início do histórico importado</Selo>
            </li>
          ) : null}
          {fimHistorico ? (
            <li>
              <Selo tom="neutro">Fim do histórico importado</Selo>
            </li>
          ) : null}
        </ul>
      ) : null}
      {notas.map((n) => (
        <p key={n} className={estilos.nota}>
          {n}
        </p>
      ))}
    </div>
  );
}

/** Lacunas e meses parciais do intervalo, lidos das bandeiras de `meses[]` (so contagem). */
function SituacaoDoIntervalo({ analise }: { analise: Analise }) {
  const lacunas = analise.meses.filter((m) => m.sem_extrato).length;
  const parciais = analise.meses.filter((m) => m.parcial && !m.sem_extrato).length;
  if (lacunas === 0 && parciais === 0) {
    return null;
  }
  return (
    <div className={estilos.situacao}>
      {lacunas > 0 ? (
        <p className={estilos.nota}>
          {plural(lacunas, "mês sem extrato importado", "meses sem extrato importado")} neste
          período: aparecem como lacuna no gráfico, nunca como zero.
        </p>
      ) : null}
      {parciais > 0 ? (
        <p className={estilos.nota}>
          {plural(parciais, "mês parcial", "meses parciais")}: o período corta o mês ou o extrato
          não cobre o mês todo.
        </p>
      ) : null}
    </div>
  );
}

/** Filtros da URL ainda nao validados (so enquanto os valores carregam: os chips nao piscam). */
function filtrosTentativos(pedido: Pick<PedidoPainel, "categoria" | "foco">): FiltrosPainel {
  const categoria =
    pedido.categoria !== null && /^[1-9]\d{0,9}$/.test(pedido.categoria)
      ? Number(pedido.categoria)
      : null;
  return { categoria, foco: ehMesValido(pedido.foco) ? pedido.foco : null };
}

export default function Painel() {
  const meses = useMeses();
  const offline = useOffline();
  const [parametros] = useSearchParams();
  const lista: Mes[] = useMemo(
    () => (meses.data === undefined ? [] : ordenarMaisRecentes(meses.data)),
    [meses.data],
  );
  const texto = parametros.toString();
  const pedido = useMemo(() => lerPedidoPainel(new URLSearchParams(texto)), [texto]);
  const resolvido = useMemo(() => resolverPeriodo(pedido, lista), [pedido, lista]);

  if (meses.isPending) {
    return <Carregando />;
  }

  if (meses.isError) {
    return (
      <div className={estilos.pagina}>
        <Cabecalho />
        <ErroComRetentativa
          mensagem={mensagemDeErro(meses.error, offline)}
          tentando={meses.isFetching}
          onTentarNovamente={() => void meses.refetch()}
        />
      </div>
    );
  }

  if (resolvido === null) {
    return <SemExtratos />;
  }
  return <PainelDoPeriodo lista={lista} resolvido={resolvido} pedido={pedido} />;
}

function SemExtratos() {
  const transicao = transicaoDePaginaDisponivel();
  return (
    <div className={estilos.pagina}>
      <Cabecalho />
      <EstadoVazio
        titulo="Importe seu primeiro extrato"
        descricao="Com um extrato, o painel mostra entradas, saídas, para onde foi o dinheiro e a evolução mês a mês."
      >
        <Link
          to="/importar"
          viewTransition={transicao}
          className={`${estilosBotao.botao} ${estilosBotao.primario}`}
        >
          Importar primeiro extrato
        </Link>
      </EstadoVazio>
    </div>
  );
}

interface PropsPainelDoPeriodo {
  readonly lista: readonly Mes[];
  readonly resolvido: PeriodoResolvido;
  readonly pedido: PedidoPainel;
}

function alvoDoLink(
  periodo: PeriodoPainel,
  filtros: FiltrosPainel,
  nome: (id: number) => string,
): string {
  const partes: string[] = [];
  if (filtros.categoria !== null) {
    partes.push(nome(filtros.categoria).toLowerCase());
  }
  if (filtros.foco !== null) {
    partes.push(rotuloMes(filtros.foco));
  } else {
    partes.push(periodo.modo === "mes" ? rotuloMes(periodo.mes) : "no período");
  }
  return partes.join(" · ");
}

function PainelDoPeriodo({ lista, resolvido, pedido }: PropsPainelDoPeriodo) {
  const offline = useOffline();
  const transicao = transicaoDePaginaDisponivel();
  const [, setParametros] = useSearchParams();
  const [anuncio, setAnuncio] = useState("");
  const { periodo } = resolvido;
  const dataDeHoje = useMemo(hoje, []);

  const limites = limitesDoHistorico(lista);
  const primeiroMes = lista[lista.length - 1]?.mes ?? "";
  const janela = periodo.modo === "mes" ? janelaDaEvolucao(periodo.mes, primeiroMes) : undefined;
  const cubo = useAnalise(periodo);
  // Modo mes: 12 meses terminando no mes (evolucao e serie da categoria). Intervalo: o mesmo cubo.
  const janelaCubo = useAnalise(janela);
  const evolucao = periodo.modo === "mes" ? janelaCubo : cubo;
  const categorias = useCategorias();
  const orcamentos = useOrcamentos();

  const nomes = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of cubo.data?.categorias ?? []) {
      m.set(c.categoria_id, c.nome);
    }
    for (const c of janelaCubo.data?.categorias ?? []) {
      m.set(c.categoria_id, c.nome);
    }
    for (const c of categorias.data ?? []) {
      m.set(c.id, c.nome);
    }
    return m;
  }, [cubo.data, janelaCubo.data, categorias.data]);
  const nome = useCallback(
    (id: number | null | undefined) =>
      id === null || id === undefined ? "Sem categoria" : (nomes.get(id) ?? `Categoria ${id}`),
    [nomes],
  );

  const analise = cubo.data;
  const pronto =
    analise !== undefined &&
    (periodo.modo !== "mes" || janelaCubo.data !== undefined || janelaCubo.isError) &&
    !categorias.isPending;
  const resolvidos = useMemo(() => {
    if (!pronto || analise === undefined) {
      return { ...filtrosTentativos(pedido), avisos: [] as readonly string[] };
    }
    const ids = new Set<number>();
    const naoSaida = new Set<number>();
    const marcar = (id: number, tipo: string) => (tipo === "saida" ? ids : naoSaida).add(id);
    for (const fonte of [analise.categorias, janelaCubo.data?.categorias ?? []]) {
      for (const c of fonte) {
        marcar(c.categoria_id, c.tipo);
      }
    }
    for (const c of categorias.data ?? []) {
      marcar(c.id, c.tipo);
    }
    return resolverFiltros(pedido, periodo, {
      categorias: ids,
      naoSaida,
      mesesDoPeriodo: new Set(analise.meses.map((m) => m.mes)),
    });
  }, [pronto, analise, janelaCubo.data, categorias.data, pedido, periodo]);
  const filtros: FiltrosPainel = { categoria: resolvidos.categoria, foco: resolvidos.foco };

  const navegar = (p: PeriodoPainel, f: FiltrosPainel) =>
    setParametros(serializarPainel(p, f), { preventScrollReset: true });
  const aplicarFiltros = (f: FiltrosPainel) => {
    navegar(periodo, f);
    setAnuncio(
      anuncioDeFiltros([
        ...(f.categoria === null ? [] : [nome(f.categoria)]),
        ...(f.foco === null ? [] : [rotuloMes(f.foco)]),
      ]),
    );
  };
  const abrirMes = (mes: string) => {
    navegar(periodoDoMesInteiro(mes), { categoria: filtros.categoria, foco: null });
    setAnuncio(`Mostrando ${rotuloMes(mes)}`);
  };
  const ctx: ContextoPainel = {
    periodo,
    filtros,
    nome,
    hoje: dataDeHoje,
    offline,
    transicao,
    alternarCategoria: (id) =>
      aplicarFiltros({ ...filtros, categoria: filtros.categoria === id ? null : id }),
    alternarFoco: (mes) => aplicarFiltros({ ...filtros, foco: filtros.foco === mes ? null : mes }),
    abrirMes: (mes) => {
      if (periodo.modo === "mes" && periodo.mes === mes) {
        return;
      }
      abrirMes(mes);
    },
  };

  const metaMensal = (id: number) =>
    orcamentos.data?.find((o) => o.categoria_id === id)?.limite_centavos;
  const semLancamentos =
    analise !== undefined && selecionarQuantidade(analise, { categoria: null, foco: null }) === 0;

  const chips = [
    ...(filtros.categoria === null
      ? []
      : [{ chave: "categoria", rotulo: "Categoria", valor: nome(filtros.categoria) }]),
    ...(filtros.foco === null
      ? []
      : [{ chave: "foco", rotulo: "Mês", valor: rotuloMes(filtros.foco) }]),
  ];

  const seletorMes = (
    <Seletor
      className={estilos.seletorMes}
      rotulo="Mês"
      value={periodo.modo === "mes" ? periodo.mes : ""}
      onChange={(e) => {
        if (e.target.value !== "") {
          abrirMes(e.target.value);
        }
      }}
      opcoes={[
        ...(periodo.modo === "intervalo" ? [{ valor: "", rotulo: "Período personalizado" }] : []),
        ...lista.map((m) => ({ valor: m.mes, rotulo: rotuloMesTitulo(m.mes) })),
      ]}
    />
  );

  const voltarAoMes = () => {
    const mesDoFim = periodo.ate.slice(0, 7);
    abrirMes(lista.some((m) => m.mes === mesDoFim) ? mesDoFim : (lista[0]?.mes ?? mesDoFim));
  };

  const rotuloIntervalo =
    periodo.modo === "intervalo"
      ? `${rotuloData(periodo.de) ?? periodo.de} – ${rotuloData(periodo.ate) ?? periodo.ate}`
      : "";

  // O calendario nunca abre com uma data depois do ultimo extrato (o campo teria `max` menor).
  let ateDoCalendario = periodo.ate;
  if (limites !== null && ateDoCalendario > limites.max) {
    ateDoCalendario = limites.max;
  }
  const calendario =
    limites === null ? null : (
      <BotaoCalendario
        de={periodo.de}
        ate={ateDoCalendario}
        min={limites.min}
        max={limites.max}
        atalhos={atalhosDePeriodo(limites.min, limites.max)}
        ativo={periodo.modo === "intervalo"}
        onAplicar={(de, ate) => {
          navegar({ modo: "intervalo", de, ate }, { categoria: filtros.categoria, foco: null });
          setAnuncio(`Mostrando de ${rotuloData(de) ?? de} a ${rotuloData(ate) ?? ate}`);
        }}
      />
    );

  const avisos = [resolvido.aviso, ...resolvidos.avisos].filter((a): a is string => a !== null);
  const nMeses = analise?.meses.length;

  return (
    <div className={estilos.pagina}>
      <BlocoPrimeirosPassos lista={lista} transicao={transicao} />

      <Cabecalho
        extra={
          <div className={estilos.controles}>
            {seletorMes}
            {calendario}
          </div>
        }
      >
        <div className={estilos.rotuloPeriodo}>
          <p className={estilos.mesAtual}>
            {periodo.modo === "mes" ? rotuloMesTitulo(periodo.mes) : rotuloIntervalo}
          </p>
          {periodo.modo === "intervalo" ? (
            <>
              {nMeses === undefined ? null : (
                <span className={estilos.contagem}>{plural(nMeses, "mês", "meses")}</span>
              )}
              <button type="button" className={estilos.voltar} onClick={voltarAoMes}>
                Voltar ao mês
              </button>
            </>
          ) : null}
        </div>
      </Cabecalho>

      {periodo.modo === "mes" ? (
        <SituacaoDoMes situacao={situacaoDoMes([...lista], periodo.mes, dataDeHoje)} />
      ) : analise === undefined ? null : (
        <SituacaoDoIntervalo analise={analise} />
      )}

      {avisos.map((a) => (
        <Aviso key={a} tom="info">
          {a}
        </Aviso>
      ))}

      <ChipsFiltro
        chips={chips}
        onRemover={(chave) =>
          aplicarFiltros({
            categoria: chave === "categoria" ? null : filtros.categoria,
            foco: chave === "foco" ? null : filtros.foco,
          })
        }
        onLimpar={() => aplicarFiltros({ categoria: null, foco: null })}
      />
      <p className="visualmente-oculto" role="status">
        {anuncio}
      </p>

      {semLancamentos && !cubo.isFetching ? (
        <EstadoVazio
          titulo="Nenhum lançamento neste período"
          descricao="Não há movimentos importados entre essas datas. Escolha outro período ou outro mês."
        />
      ) : (
        <>
          <BlocoCartoes cubo={cubo} evolucao={evolucao} ctx={ctx} />

          <div className={estilos.grade}>
            <BlocoEvolucao
              evolucao={evolucao}
              ctx={ctx}
              metaMensal={filtros.categoria === null ? undefined : metaMensal(filtros.categoria)}
            />
            <BlocoMetas cubo={cubo} ctx={ctx} />
          </div>

          <div className={`${estilos.grade} ${estilos.gradeDupla}`}>
            <BlocoGastos cubo={cubo} ctx={ctx} metaMensal={metaMensal} />
            <BlocoInsights cubo={cubo} ctx={ctx} />
          </div>

          {analise === undefined ? null : (
            <p className={estilos.rodape}>
              <Link to={caminhoTransacoesDoPainel(periodo, filtros)} viewTransition={transicao}>
                {`Ver ${plural(selecionarQuantidade(analise, filtros), "transação", "transações")} (${alvoDoLink(
                  periodo,
                  filtros,
                  nome,
                )}) →`}
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}
