/**
 * Hooks finos da tela Pessoas (so admin). As consultas so ligam quando a tela ja sabe que
 * a pessoa administra (`ligada`): membro nem chega a pedir.
 *
 * Os codigos de convite e de redefinicao vem uma unica vez na resposta: as mutacoes que os
 * geram usam `gcTime: 0` (o resultado nao fica no cache depois que a tela o descarta) e a
 * tela guarda o codigo so no proprio estado. Nada vai para o armazenamento do navegador.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type AlteracaoPessoa, chaves } from "../../nucleo";
import { deveRetentar } from "../app/consultas";
import { useEndpoints } from "./consultas";
import { comSinal, invalidarApos } from "./invalidar";
import type { ComSinal } from "./mutacoes";

export function usePessoas(ligada = true) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.pessoas(),
    queryFn: ({ signal }) => api.pessoas({ signal }),
    enabled: ligada,
    retry: deveRetentar,
  });
}

export function useConvites(ligada = true) {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.convites(),
    queryFn: ({ signal }) => api.convites({ signal }),
    enabled: ligada,
    retry: deveRetentar,
  });
}

export function useCriarConvite() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ComSinal = {}) => api.criarConvite(comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "criar_convite"),
    gcTime: 0,
  });
}

export function useRevogarConvite() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly conviteId: number } & ComSinal) =>
      api.revogarConvite(v.conviteId, comSinal(v.signal)),
    onSettled: () => invalidarApos(qc, "revogar_convite"),
  });
}

export function useAlterarPessoa() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly usuarioId: number; readonly entrada: AlteracaoPessoa } & ComSinal) =>
      api.alterarPessoa(v.usuarioId, v.entrada, comSinal(v.signal)),
    onSuccess: () => invalidarApos(qc, "alterar_pessoa"),
  });
}

export function useGerarRedefinicao() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly usuarioId: number } & ComSinal) =>
      api.gerarRedefinicao(v.usuarioId, comSinal(v.signal)),
    gcTime: 0,
  });
}
