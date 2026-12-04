/**
 * Hooks FINOS de escrita: chamam o endpoint do nucleo e aplicam as regras de invalidacao
 * do nucleo (`chavesInvalidadas`). Mutations nao repetem (padrao do QueryClient).
 *
 * Toda mutation aceita `signal` opcional nas variaveis: a tela aborta (ex.: ao sair) e o
 * upload/correcao em andamento e cancelado. O `signal` nunca vai no corpo.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AtualizacaoCategoria,
  CorrecaoEntrada,
  EntradaImportacao,
  NovaCategoria,
} from "../../nucleo";
import { useEndpoints } from "./consultas";
import { comSinal, invalidarApos } from "./invalidar";

export interface ComSinal {
  readonly signal?: AbortSignal;
}

export function useCorrigirTransacao() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      v: { readonly transacaoId: number; readonly entrada: CorrecaoEntrada } & ComSinal,
    ) => api.corrigirTransacao(v.transacaoId, v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "corrigir_transacao"),
  });
}

export function useImportar() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly entrada: EntradaImportacao } & ComSinal) =>
      api.importar(v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "importar"),
  });
}

export function useDesfazerImportacao() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly importacaoId: number } & ComSinal) =>
      api.desfazerImportacao(v.importacaoId, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "desfazer_importacao"),
  });
}

export function useCriarCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly entrada: NovaCategoria } & ComSinal) =>
      api.criarCategoria(v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "criar_categoria"),
  });
}

export function useAtualizarCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      v: { readonly categoriaId: number; readonly entrada: AtualizacaoCategoria } & ComSinal,
    ) => api.atualizarCategoria(v.categoriaId, v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "atualizar_categoria"),
  });
}

export function useExcluirCategoria() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly categoriaId: number; readonly moverPara?: number } & ComSinal) =>
      api.excluirCategoria(v.categoriaId, v.moverPara, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "excluir_categoria"),
  });
}

export function useAtualizarRegra() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly regraId: number; readonly ativa: boolean } & ComSinal) =>
      api.atualizarRegra(v.regraId, v.ativa, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "atualizar_regra"),
  });
}

export function useDefinirOrcamento() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly categoriaId: number; readonly limiteCentavos: number } & ComSinal) =>
      api.definirOrcamento(v.categoriaId, v.limiteCentavos, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "definir_orcamento"),
  });
}

export function useRemoverOrcamento() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly categoriaId: number } & ComSinal) =>
      api.removerOrcamento(v.categoriaId, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "remover_orcamento"),
  });
}

export function useExcluirRegra() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly regraId: number } & ComSinal) =>
      api.excluirRegra(v.regraId, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "excluir_regra"),
  });
}

export function useReprocessar() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly incluirRevisao?: boolean } & ComSinal = {}) =>
      api.reprocessar(v.incluirRevisao === true, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "reprocessar"),
  });
}
