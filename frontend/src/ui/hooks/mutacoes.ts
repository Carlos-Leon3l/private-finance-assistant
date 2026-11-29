/**
 * Hooks FINOS de escrita: chamam o endpoint do nucleo e aplicam as regras de invalidacao
 * do nucleo (`chavesInvalidadas`). Mutations nao repetem (padrao do QueryClient).
 */
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type AtualizacaoCategoria,
  type CorrecaoEntrada,
  chavesInvalidadas,
  type EntradaImportacao,
  type Mutacao,
  type NovaCategoria,
} from "../../nucleo";
import { useEndpoints } from "./consultas";

export async function invalidarApos(cliente: QueryClient, mutacao: Mutacao): Promise<void> {
  await Promise.all(
    chavesInvalidadas(mutacao).map((queryKey) => cliente.invalidateQueries({ queryKey })),
  );
}

export function useCorrigirTransacao() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly transacaoId: number; readonly entrada: CorrecaoEntrada }) =>
      api.corrigirTransacao(v.transacaoId, v.entrada),
    onSuccess: () => invalidarApos(qc, "corrigir_transacao"),
  });
}

export function useImportar() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaImportacao) => api.importar(entrada),
    onSuccess: () => invalidarApos(qc, "importar"),
  });
}

export function useDesfazerImportacao() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (importacaoId: number) => api.desfazerImportacao(importacaoId),
    onSuccess: () => invalidarApos(qc, "desfazer_importacao"),
  });
}

export function useCriarCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entrada: NovaCategoria) => api.criarCategoria(entrada),
    onSuccess: () => invalidarApos(qc, "criar_categoria"),
  });
}

export function useAtualizarCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly categoriaId: number; readonly entrada: AtualizacaoCategoria }) =>
      api.atualizarCategoria(v.categoriaId, v.entrada),
    onSuccess: () => invalidarApos(qc, "atualizar_categoria"),
  });
}

export function useExcluirCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly categoriaId: number; readonly moverPara?: number }) =>
      api.excluirCategoria(v.categoriaId, v.moverPara),
    onSuccess: () => invalidarApos(qc, "excluir_categoria"),
  });
}

export function useAtualizarRegra() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly regraId: number; readonly ativa: boolean }) =>
      api.atualizarRegra(v.regraId, v.ativa),
    onSuccess: () => invalidarApos(qc, "atualizar_regra"),
  });
}

export function useExcluirRegra() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (regraId: number) => api.excluirRegra(regraId),
    onSuccess: () => invalidarApos(qc, "excluir_regra"),
  });
}

export function useReprocessar() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (incluirRevisao: boolean = false) => api.reprocessar(incluirRevisao),
    onSuccess: () => invalidarApos(qc, "reprocessar"),
  });
}
