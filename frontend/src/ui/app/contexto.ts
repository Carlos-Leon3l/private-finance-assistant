import { createContext, useContext } from "react";
import type { ClienteApi } from "../../nucleo";

/** Cliente da API injetado por `main.tsx` (a ui nunca cria config propria). */
export const ContextoCliente = createContext<ClienteApi | null>(null);

export function useClienteApi(): ClienteApi {
  const cliente = useContext(ContextoCliente);
  if (cliente === null) {
    throw new Error("ContextoCliente ausente: envolva a arvore com <App cliente={...} />");
  }
  return cliente;
}
