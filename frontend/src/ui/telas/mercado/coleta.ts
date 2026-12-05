/**
 * Andamento do "Atualizar agora": a coleta e uma tarefa `coletar_mercado` na fila do worker.
 * `useTarefas` repete a cada 3 s so enquanto houver tarefa ativa. Quando a coleta sai de
 * ativa, aplica o evento `coleta_concluida` (cotacoes, manchetes e resumo recarregam).
 *
 * So a fila da coleta e consultada (`/tarefas?tipo=coletar_mercado`): tarefas de
 * classificacao pendentes nao mantem o polling desta tela.
 *
 * Worker parado: a API nao sabe se o worker esta rodando. O sinal e o mesmo da casca
 * (`/saude`: fora do ar = erro) mais a fila: tarefa que continua `pendente` (ninguem pegou)
 * por mais de `ESPERA_WORKER_MS` desde `criada_em` (hora da API, nao a da montagem da tela)
 * = o worker nao esta processando.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { Tarefa } from "../../../nucleo";
import { invalidarApos, useAtualizarMercado, useSaude, useTarefas } from "../../hooks";

export const TIPO_COLETA = "coletar_mercado";
export const ESPERA_WORKER_MS = 20_000;
const CONSULTA_COLETA = { tipo: TIPO_COLETA } as const;

export type FaseColeta = "parada" | "pendente" | "processando";

export interface EstadoColeta {
  readonly fase: FaseColeta;
  /** Pedido em envio ou coleta na fila/em andamento. */
  readonly coletando: boolean;
  /** Ha coleta pendente ha mais de `ESPERA_WORKER_MS` sem o worker pegar. */
  readonly workerParado: boolean;
  /** API fora do ar segundo `/saude` (mesmo sinal do indicador do cabecalho). */
  readonly assistenteForaDoAr: boolean;
  /** A ultima coleta acompanhada nesta visita falhou. */
  readonly falhou: boolean;
  /** A ultima coleta acompanhada nesta visita terminou bem. */
  readonly concluiu: boolean;
  readonly pedir: () => void;
  readonly enviando: boolean;
  readonly erroPedido: unknown;
}

function coletaAtiva(tarefas: readonly Tarefa[] | undefined): Tarefa | undefined {
  return tarefas?.find(
    (t) => t.tipo === TIPO_COLETA && (t.status === "pendente" || t.status === "processando"),
  );
}

export function useColeta(): EstadoColeta {
  const qc = useQueryClient();
  const tarefas = useTarefas(CONSULTA_COLETA);
  const saude = useSaude();
  const pedido = useAtualizarMercado();
  const [acompanhada, setAcompanhada] = useState<number | null>(null);
  const ativa = coletaAtiva(tarefas.data);
  const fase: FaseColeta =
    ativa === undefined ? "parada" : ativa.status === "pendente" ? "pendente" : "processando";

  // Prazo do aviso, contado da `criada_em` da API (sem data valida, sem aviso).
  const criadaEm = fase === "pendente" ? Date.parse(ativa?.criada_em ?? "") : Number.NaN;
  const limite = Number.isNaN(criadaEm) ? null : criadaEm + ESPERA_WORKER_MS;
  // Cada leitura da fila (a cada 3 s) re-renderiza e reavalia; o timer cobre o instante exato.
  void tarefas.dataUpdatedAt;
  const [, forcar] = useState(0);
  useEffect(() => {
    if (limite === null) {
      return undefined;
    }
    const falta = limite - Date.now();
    if (falta <= 0) {
      return undefined;
    }
    const t = window.setTimeout(() => forcar((n) => n + 1), falta);
    return () => window.clearTimeout(t);
  }, [limite]);
  const workerParado = limite !== null && Date.now() >= limite;

  // Transicao ativa -> inativa: a coleta terminou (bem ou mal). Recarrega o mercado.
  const ativaAntes = useRef<boolean | undefined>(undefined);
  const temDados = tarefas.data !== undefined;
  const ativo = ativa !== undefined;
  useEffect(() => {
    if (!temDados) {
      return;
    }
    if (ativaAntes.current === true && !ativo) {
      void invalidarApos(qc, "coleta_concluida");
    }
    ativaAntes.current = ativo;
  }, [ativo, temDados, qc]);

  const final =
    acompanhada === null || ativa?.id === acompanhada
      ? undefined
      : tarefas.data?.find((t) => t.id === acompanhada);

  return {
    fase,
    coletando: pedido.isPending || ativa !== undefined,
    workerParado,
    assistenteForaDoAr: saude.isError || saude.data?.banco === "erro",
    falhou: final?.status === "falhou",
    concluiu: final?.status === "concluida",
    enviando: pedido.isPending,
    erroPedido: pedido.error,
    pedir: () => {
      pedido.mutate(
        {},
        {
          onSuccess: (r) => setAcompanhada(r.tarefa_id),
        },
      );
    },
  };
}
