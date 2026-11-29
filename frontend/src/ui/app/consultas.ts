import { QueryClient } from "@tanstack/react-query";
import { ehErroApi } from "../../nucleo";

const MAX_TENTATIVAS = 2;

/** Nao repete erros 4xx (repetir nao muda o resultado); demais ate 2 vezes. */
export function deveRetentar(falhas: number, erro: unknown): boolean {
  if (ehErroApi(erro) && (erro.ehErroDoCliente || erro.codigo === "cancelado")) {
    return false;
  }
  return falhas < MAX_TENTATIVAS;
}

export function criarClienteConsultas(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: deveRetentar, refetchOnWindowFocus: true, staleTime: 30_000 },
      mutations: { retry: false },
    },
  });
}
