/** Tipos e funcoes pequenas compartilhadas pelos blocos do Painel (sem regra de negocio). */
import type { DataCivil } from "../../../nucleo";
import type { Analise } from "../../../nucleo/api/endpoints";
import type { FiltrosPainel, PeriodoPainel } from "../../../nucleo/dominio/periodo";

/** O que um bloco precisa saber de uma consulta de `/analise` (o resto e do TanStack). */
export interface ConsultaCubo {
  readonly data: Analise | undefined;
  readonly isError: boolean;
  readonly error: unknown;
  readonly isFetching: boolean;
  readonly refetch: () => unknown;
}

export interface ContextoPainel {
  readonly periodo: PeriodoPainel;
  readonly filtros: FiltrosPainel;
  /** Nome da categoria (`null` = "Sem categoria"). */
  readonly nome: (id: number | null | undefined) => string;
  readonly hoje: DataCivil;
  readonly offline: boolean;
  readonly transicao: boolean;
  readonly alternarCategoria: (id: number) => void;
  readonly alternarFoco: (mes: string) => void;
  readonly abrirMes: (mes: string) => void;
}

/** Cor estavel por categoria (paleta de 8 series dos tokens), a mesma em todos os blocos. */
export function corDaCategoria(id: number | null): string {
  return id === null ? "var(--cor-alerta)" : `var(--cor-serie-${(id % 8) + 1})`;
}

/** Chave do item de categoria nos graficos (`c<id>`). */
export function chaveDaCategoria(id: number | null): string {
  return id === null ? "sem-categoria" : `c${id}`;
}

/** Inverso de `chaveDaCategoria`; `null` se nao for uma categoria selecionavel. */
export function idDaChave(chave: string): number | null {
  const m = /^c(\d+)$/.exec(chave);
  return m === null ? null : Number(m[1]);
}
