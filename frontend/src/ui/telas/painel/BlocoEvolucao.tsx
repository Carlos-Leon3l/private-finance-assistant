/**
 * Evolucao de entradas x saidas (ate 12 meses terminando no mes escolhido), com valores de
 * `/meses`. Mes sem extrato vira LACUNA explicita ("sem extrato"), nunca zero.
 */
import type { DataCivil, Mes } from "../../../nucleo";
import {
  contarLacunas,
  cruzaAno,
  janelaEvolucao,
  LIMITE_EVOLUCAO,
  mesDaData,
  periodoDoMes,
  plural,
  rotuloMes,
  rotuloMesCurto,
} from "../../../nucleo/dominio/meses";
import { Cartao } from "../../componentes/Cartao";
import { BarrasMensais, type MesGrafico } from "../../graficos";

export interface PropsBlocoEvolucao {
  /** Todos os meses com movimento (de `/meses`). */
  readonly meses: readonly Mes[];
  /** Mes escolhido: a janela termina nele. */
  readonly mes: string;
  readonly hoje: DataCivil;
}

function descricao(total: number, lacunas: number, inicio: string, fim: string): string {
  if (total === 1) {
    return `Só ${rotuloMes(fim)} importado até aqui.`;
  }
  const periodo = `De ${rotuloMes(inicio)} a ${rotuloMes(fim)}`;
  if (lacunas === 0) {
    return `${periodo}.`;
  }
  return `${periodo}; ${plural(lacunas, "mês", "meses")} sem extrato importado.`;
}

export function BlocoEvolucao({ meses, mes, hoje }: PropsBlocoEvolucao) {
  const pontos = janelaEvolucao(meses, mes, LIMITE_EVOLUCAO);
  const primeiro = pontos[0];
  const ultimo = pontos[pontos.length - 1];
  if (primeiro === undefined || ultimo === undefined) {
    return null;
  }
  const mesDeHoje = mesDaData(hoje);
  const comAno = cruzaAno(pontos);
  const dados: MesGrafico[] = pontos.map((p, i) => {
    const nota =
      p.dados === null
        ? undefined
        : p.mes === mesDeHoje
          ? "em andamento"
          : periodoDoMes(p.dados).parcial
            ? "parcial"
            : undefined;
    return {
      chave: p.mes,
      rotulo: rotuloMesCurto(p.mes, comAno && (i === 0 || p.mes.endsWith("-01"))),
      rotuloCompleto: rotuloMes(p.mes),
      valores: p.dados === null ? null : { entradas: p.dados.entradas, saidas: p.dados.saidas },
      ...(nota === undefined ? {} : { nota }),
    };
  });
  return (
    <Cartao>
      <BarrasMensais
        titulo="Entradas e saídas por mês"
        descricao={descricao(pontos.length, contarLacunas(pontos), primeiro.mes, ultimo.mes)}
        meses={dados}
      />
    </Cartao>
  );
}
