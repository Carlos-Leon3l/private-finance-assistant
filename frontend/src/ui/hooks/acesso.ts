/**
 * Hooks finos de acesso (Fase 3a): estado da instalacao, usuario da sessao e as acoes de
 * entrar/sair/conta. A sessao e so o cookie HttpOnly: nada daqui vai para o armazenamento
 * do navegador. Limpar o cache e navegar fica com quem chama (telas e guarda de sessao).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type AceiteConvite,
  type AtualizacaoEu,
  chaves,
  type Login,
  type PrimeiroAdmin,
  type TrocaSenha,
  type UsoRedefinicao,
} from "../../nucleo";
import { deveRetentar } from "../app/consultas";
import { useEndpoints } from "./consultas";
import { comSinal } from "./invalidar";
import type { ComSinal } from "./mutacoes";

/** Publico: `configurado = false` leva ao primeiro acesso. */
export function useEstadoAcesso() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.acesso(),
    queryFn: ({ signal }) => api.estadoAcesso({ signal }),
    staleTime: 0,
    retry: deveRetentar,
  });
}

/** Usuario da sessao. Um 401 aqui (ou em qualquer consulta) leva a tela Entrar. */
export function useEu() {
  const api = useEndpoints();
  return useQuery({
    queryKey: chaves.eu(),
    queryFn: ({ signal }) => api.eu({ signal }),
    staleTime: 5 * 60_000,
    retry: deveRetentar,
  });
}

export function useEntrar() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly entrada: Login } & ComSinal) =>
      api.entrar(v.entrada, comSinal(v.signal)),
  });
}

export function usePrimeiroAdmin() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly entrada: PrimeiroAdmin } & ComSinal) =>
      api.primeiroAdmin(v.entrada, comSinal(v.signal)),
  });
}

export function useAceitarConvite() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly entrada: AceiteConvite } & ComSinal) =>
      api.aceitarConvite(v.entrada, comSinal(v.signal)),
  });
}

export function useUsarRedefinicao() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly entrada: UsoRedefinicao } & ComSinal) =>
      api.usarRedefinicao(v.entrada, comSinal(v.signal)),
  });
}

export function useAtualizarEu() {
  const api = useEndpoints();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { readonly entrada: AtualizacaoEu } & ComSinal) =>
      api.atualizarEu(v.entrada, comSinal(v.signal)),
    onSuccess: (eu) => qc.setQueryData(chaves.eu(), eu),
  });
}

export function useTrocarSenha() {
  const api = useEndpoints();
  return useMutation({
    mutationFn: (v: { readonly entrada: TrocaSenha } & ComSinal) =>
      api.trocarSenha(v.entrada, comSinal(v.signal)),
  });
}

export function useEncerrarSessao() {
  const api = useEndpoints();
  return useMutation({ mutationFn: (v: ComSinal = {}) => api.sair(comSinal(v.signal)) });
}

export function useSairDeTodos() {
  const api = useEndpoints();
  return useMutation({ mutationFn: (v: ComSinal = {}) => api.sairDeTodos(comSinal(v.signal)) });
}
