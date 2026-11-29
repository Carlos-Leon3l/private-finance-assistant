/**
 * Hooks FINOS de leitura: so adaptam o nucleo (endpoints, chaves, polling) ao TanStack Query.
 * Nenhuma regra de negocio mora aqui.
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  type ConsultaTarefas,
  chaves,
  criarEndpoints,
  type Endpoints,
  type FiltrosTransacoes,
  intervaloSaude,
  intervaloTarefas,
  type PaginaTransacoes,
} from "../../nucleo";
import { deveRetentar } from "../app/consultas";
import { useClienteApi } from "../app/contexto";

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

/** Polling de 3 s so enquanto houver tarefa pendente/processando; para ao desmontar. */
export function useTarefas(consulta: ConsultaTarefas = {}) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.tarefas(consulta),
    queryFn: ({ signal }) => api.tarefas(consulta, { signal }),
    retry: deveRetentar,
    refetchInterval: (q) => intervaloTarefas(q.state.data),
  });
}
