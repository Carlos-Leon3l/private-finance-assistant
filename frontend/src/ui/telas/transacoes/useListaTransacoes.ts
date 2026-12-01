import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import type { FiltrosTransacoes } from "../../../nucleo/api/endpoints";
import { chaves } from "../../../nucleo/estado/chaves";
import { deveRetentar } from "../../app/consultas";
import { POR_PAGINA_TRANSACOES, proximaPagina, useEndpoints } from "../../hooks";

/**
 * Igual a `useTransacoes` (mesma chave, 50/pagina, mesma invalidacao), mas ao trocar de
 * filtro mantem a lista anterior na tela (`placeholderData`) ate a nova chegar. A paginacao
 * recomeca do zero: a chave nova nasce so com a pagina 1.
 */
export function useListaTransacoes(filtros: FiltrosTransacoes) {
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
    placeholderData: keepPreviousData,
  });
}
