/**
 * Politica de polling (funcoes puras). `false` = nao repetir.
 * - Tarefas: a cada 3 s enquanto houver tarefa pendente/processando; senao para (RF-05).
 * - Saude: a cada 30 s (RF-02); 3 s enquanto houver fila, para o progresso andar.
 */
import type { Saude, StatusTarefa } from "../api/endpoints";

export const INTERVALO_TAREFAS_MS = 3_000;
export const INTERVALO_SAUDE_MS = 30_000;

const STATUS_ATIVOS: ReadonlySet<StatusTarefa> = new Set<StatusTarefa>(["pendente", "processando"]);

export function haTarefasAtivas(
  tarefas: ReadonlyArray<{ readonly status: StatusTarefa }> | undefined,
): boolean {
  return tarefas?.some((t) => STATUS_ATIVOS.has(t.status)) ?? false;
}

export function intervaloTarefas(
  tarefas: ReadonlyArray<{ readonly status: StatusTarefa }> | undefined,
): number | false {
  return haTarefasAtivas(tarefas) ? INTERVALO_TAREFAS_MS : false;
}

export function intervaloSaude(saude: Pick<Saude, "tarefas_pendentes"> | undefined): number {
  return saude !== undefined && saude.tarefas_pendentes > 0
    ? INTERVALO_TAREFAS_MS
    : INTERVALO_SAUDE_MS;
}
