/**
 * Hooks FINOS de leitura: so adaptam o nucleo (endpoints, chaves, polling) ao TanStack Query.
 * Nenhuma regra de negocio mora aqui.
 */
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import {
  type ConsultaTarefas,
  chaves,
  criarEndpoints,
  type Endpoints,
  type FiltrosTransacoes,
  filaConcluiu,
  haTarefasAtivas,
  intervaloSaude,
  intervaloTarefas,
  type PaginaTransacoes,
  type PeriodoSerie,
} from "../../nucleo";
import { deveRetentar } from "../app/consultas";
import { useClienteApi } from "../app/contexto";
import { invalidarApos } from "./invalidar";

export const POR_PAGINA_TRANSACOES = 50;

export function useEndpoints(): Endpoints {
  const cliente = useClienteApi();
  return useMemo(() => criarEndpoints(cliente), [cliente]);
}

export function useSaude() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.saude(),
    queryFn: ({ signal }) => api.saude({ signal }),
    staleTime: 0,
    retry: deveRetentar,
    refetchOnWindowFocus: true,
    refetchInterval: (consulta) => intervaloSaude(consulta.state.data),
  });
}

export function useMeses() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.meses(),
    queryFn: ({ signal }) => api.meses({ signal }),
    retry: deveRetentar,
  });
}

/** `mes` indefinido = consulta desligada (ex.: ainda escolhendo o mes). */
export function useResumo(mes: string | undefined) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.resumo(mes ?? ""),
    queryFn: ({ signal }) => api.resumo(mes ?? "", { signal }),
    enabled: mes !== undefined && mes !== "",
    retry: deveRetentar,
  });
}

/** Cubo de um periodo; `undefined` desliga a consulta. Uma chave por periodo (filtros nao entram). */
export function useAnalise(periodo: { readonly de: string; readonly ate: string } | undefined) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.analise(periodo?.de ?? "", periodo?.ate ?? ""),
    queryFn: ({ signal }) => api.analise(periodo?.de ?? "", periodo?.ate ?? "", { signal }),
    enabled: periodo !== undefined,
    retry: deveRetentar,
  });
}

export function proximaPagina(ultima: PaginaTransacoes): number | undefined {
  return ultima.pagina * ultima.por_pagina < ultima.total ? ultima.pagina + 1 : undefined;
}

/** Lista paginada ("carregar mais"), 50 por pagina. */
export function useTransacoes(filtros: FiltrosTransacoes = {}) {
  const api = useEndpoints();
  return useInfiniteQuery({
    queryKey: chaves.transacoes(filtros),
    queryFn: ({ pageParam, signal }) =>
      api.transacoes(
        { ...filtros, pagina: pageParam, por_pagina: POR_PAGINA_TRANSACOES },
        { signal },
      ),
    initialPageParam: 1,
    getNextPageParam: proximaPagina,
    retry: deveRetentar,
  });
}

export function useCategorias(incluirInativas = false) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.categorias(incluirInativas),
    queryFn: ({ signal }) => api.categorias(incluirInativas, { signal }),
    retry: deveRetentar,
  });
}

/** Metas mensais (uma por categoria de saida). */
export function useOrcamentos() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.orcamentos(),
    queryFn: ({ signal }) => api.orcamentos({ signal }),
    retry: deveRetentar,
  });
}

export function useRegras() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.regras(),
    queryFn: ({ signal }) => api.regras({ signal }),
    retry: deveRetentar,
  });
}

export function useContas() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.contas(),
    queryFn: ({ signal }) => api.contas({ signal }),
    retry: deveRetentar,
  });
}

export function usePerfis() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.perfis(),
    queryFn: ({ signal }) => api.perfis({ signal }),
    retry: deveRetentar,
  });
}

export function useImportacoes() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.importacoes(),
    queryFn: ({ signal }) => api.importacoes({ signal }),
    retry: deveRetentar,
  });
}

/** Indicadores, ativos e ultima coleta (`/mercado`). */
export function useMercado() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.mercado(),
    queryFn: ({ signal }) => api.mercado({ signal }),
    retry: deveRetentar,
  });
}

/** Series base 100 do periodo (uma chave por periodo; trocar de periodo nao refaz os outros). */
export function useSerieMercado(periodo: PeriodoSerie, ligada = true) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.serieMercado(periodo),
    queryFn: ({ signal }) => api.serieMercado(periodo, { signal }),
    enabled: ligada,
    retry: deveRetentar,
    placeholderData: keepPreviousData,
  });
}

export function useAtivos(ligada = true) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.ativos(),
    queryFn: ({ signal }) => api.ativos({ signal }),
    enabled: ligada,
    retry: deveRetentar,
  });
}

export function useFontesNoticias(ligada = true) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.fontesNoticias(),
    queryFn: ({ signal }) => api.fontesNoticias({ signal }),
    enabled: ligada,
    retry: deveRetentar,
  });
}

export function useNoticias(limite = 20) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.noticias(limite),
    queryFn: ({ signal }) => api.noticias(limite, { signal }),
    retry: deveRetentar,
  });
}

/** Ultimo resumo do dia; `data === null` = ainda nao ha resumo. */
export function useBriefing() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.briefing(),
    queryFn: ({ signal }) => api.briefing({ signal }),
    retry: deveRetentar,
  });
}

/**
 * Polling de 3 s so enquanto houver tarefa pendente/processando; para ao desmontar.
 * Quando a fila esvazia (transicao ativa -> inativa), aplica o evento `fila_concluida`
 * do nucleo: painel e transacoes atualizam sem precisar focar a aba.
 */
export function useTarefas(consulta: ConsultaTarefas = {}) {
  const api = useEndpoints();
  const qc = useQueryClient();
  const resultado = useQuery({
    queryKey: chaves.tarefas(consulta),
    queryFn: ({ signal }) => api.tarefas(consulta, { signal }),
    retry: deveRetentar,
    refetchInterval: (q) => intervaloTarefas(q.state.data),
  });
  const temDados = resultado.data !== undefined;
  const ativo = haTarefasAtivas(resultado.data);
  const anterior = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    if (!temDados) {
      return;
    }
    if (filaConcluiu(anterior.current, ativo)) {
      void invalidarApos(qc, "fila_concluida");
    }
    anterior.current = ativo;
  }, [ativo, temDados, qc]);
  return resultado;
}
