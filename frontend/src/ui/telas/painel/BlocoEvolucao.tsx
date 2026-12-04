/**
 * Evolucao mensal (entradas x saidas + saldo, ou a serie de UMA categoria com a meta). Cada
 * valor vem de `meses[]`/`celulas[]` do `/analise`; mes sem extrato vira LACUNA explicita.
 * Modo mes: clicar num mes abre aquele mes. Modo intervalo: clicar alterna o mes em foco.
 */
import type { Analise } from "../../../nucleo/api/endpoints";
import {
  cruzaAno,
  mesDaData,
  plural,
  rotuloMes,
  rotuloMesCurto,
} from "../../../nucleo/dominio/meses";
import { selecionarEvolucao } from "../../../nucleo/dominio/selecao";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import { BarrasMensais, type MesGrafico } from "../../graficos";
import { type ConsultaCubo, type ContextoPainel, corDaCategoria } from "./apoio";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

export interface PropsBlocoEvolucao {
  readonly evolucao: ConsultaCubo;
  readonly ctx: ContextoPainel;
  /** Meta MENSAL da categoria filtrada (limite de `/orcamentos`), em centavos. */
  readonly metaMensal: number | undefined;
}

function descricao(analise: Analise): string {
  const meses = analise.meses;
  const primeiro = meses[0];
  const ultimo = meses[meses.length - 1];
  if (primeiro === undefined || ultimo === undefined) {
    return "";
  }
  if (meses.length === 1) {
    return `Só ${rotuloMes(ultimo.mes)} no período.`;
  }
  const lacunas = meses.filter((m) => m.sem_extrato).length;
  const base = `De ${rotuloMes(primeiro.mes)} a ${rotuloMes(ultimo.mes)}`;
  return lacunas === 0
    ? `${base}.`
    : `${base}; ${plural(lacunas, "mês", "meses")} sem extrato importado.`;
}

export function BlocoEvolucao({ evolucao, ctx, metaMensal }: PropsBlocoEvolucao) {
  const { filtros, periodo } = ctx;
  const analise = evolucao.data;

  if (evolucao.isError) {
    return (
      <Cartao className={estilos.cartaoEvolucao}>
        <ErroComRetentativa
          nivel={2}
          titulo="Não consegui carregar a evolução"
          mensagem={mensagemDeErro(evolucao.error, ctx.offline)}
          tentando={evolucao.isFetching}
          onTentarNovamente={() => void evolucao.refetch()}
        />
      </Cartao>
    );
  }
  if (analise === undefined) {
    return (
      <Cartao className={estilos.cartaoEvolucao}>
        <div className={estilos.esqueletoGrafico} aria-busy="true">
          <p className="visualmente-oculto">Carregando a evolução</p>
          <Skeleton largura="55%" altura="1.4rem" />
          <Skeleton forma="bloco" largura="100%" altura="15rem" />
        </div>
      </Cartao>
    );
  }

  const pontos = selecionarEvolucao(analise, filtros.categoria);
  const mesDeHoje = mesDaData(ctx.hoje);
  const comAno = cruzaAno(pontos.map((p) => ({ mes: p.mes, dados: null })));
  const nomeCategoria = filtros.categoria === null ? null : ctx.nome(filtros.categoria);
  const dados: MesGrafico[] = pontos.map((p, i) => {
    const nota = p.semExtrato
      ? undefined
      : p.mes === mesDeHoje
        ? "em andamento"
        : p.parcial
          ? "parcial"
          : undefined;
    return {
      chave: p.mes,
      rotulo: rotuloMesCurto(p.mes, comAno && (i === 0 || p.mes.endsWith("-01"))),
      rotuloCompleto: rotuloMes(p.mes),
      valores: p.semExtrato ? null : { entradas: p.entradas, saidas: p.saidas, saldo: p.saldo },
      ...(filtros.categoria === null ? {} : { serie: p.serie }),
      ...(nota === undefined ? {} : { nota }),
    };
  });

  const emMes = periodo.modo === "mes";
  const interativo = emMes || pontos.length >= 2;
  const selecionado = emMes ? periodo.mes : filtros.foco;
  const alternar = (chave: string) => (emMes ? ctx.abrirMes(chave) : ctx.alternarFoco(chave));

  return (
    <Cartao className={estilos.cartaoEvolucao}>
      <BarrasMensais
        titulo={nomeCategoria === null ? "Entradas e saídas por mês" : `${nomeCategoria} por mês`}
        descricao={descricao(analise)}
        meses={dados}
        preencher
        selecionado={selecionado}
        textoAnuncio={() => ""}
        {...(interativo ? { onAlternar: alternar } : {})}
        {...(nomeCategoria === null
          ? {}
          : { serieUnica: { rotulo: nomeCategoria, cor: corDaCategoria(filtros.categoria) } })}
        {...(nomeCategoria !== null && metaMensal !== undefined ? { meta: metaMensal } : {})}
      />
      {interativo ? (
        <p className={estilos.dica}>
          {emMes
            ? "Clique num mês para abrir o painel dele."
            : "Clique num mês para filtrar cartões e categorias por ele. Clique de novo para desfazer."}
        </p>
      ) : null}
    </Cartao>
  );
}
