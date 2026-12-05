/**
 * Hooks FINOS de escrita: chamam o endpoint do nucleo e aplicam as regras de invalidacao
 * do nucleo (`chavesInvalidadas`). Mutations nao repetem (padrao do QueryClient).
 *
 * Toda mutation aceita `signal` opcional nas variaveis: a tela aborta (ex.: ao sair) e o
 * upload/correcao em andamento e cancelado. O `signal` nunca vai no corpo.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AtualizacaoAtivo,
  AtualizacaoCategoria,
  AtualizacaoFonte,
  CorrecaoEntrada,
  EntradaImportacao,
  NovaCategoria,
  NovaFonte,
  NovoAtivo,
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

/** POST /mercado/atualizar: so enfileira (202). O andamento vem de /tarefas. */
export function useAtualizarMercado() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ComSinal = {}) => api.atualizarMercado(comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "atualizar_mercado"),
  });
}

export function useCriarAtivo() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly entrada: NovoAtivo } & ComSinal) =>
      api.criarAtivo(v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "criar_ativo"),
  });
}

export function useAtualizarAtivo() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly ativoId: number; readonly entrada: AtualizacaoAtivo } & ComSinal) =>
      api.atualizarAtivo(v.ativoId, v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "atualizar_ativo"),
  });
}

export function useRemoverAtivo() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly ativoId: number } & ComSinal) =>
      api.removerAtivo(v.ativoId, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "remover_ativo"),
  });
}

export function useCriarFonte() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly entrada: NovaFonte } & ComSinal) =>
      api.criarFonte(v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "criar_fonte"),
  });
}

export function useAtualizarFonte() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly fonteId: number; readonly entrada: AtualizacaoFonte } & ComSinal) =>
      api.atualizarFonte(v.fonteId, v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "atualizar_fonte"),
  });
}

export function useRemoverFonte() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly fonteId: number } & ComSinal) =>
      api.removerFonte(v.fonteId, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "remover_fonte"),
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
