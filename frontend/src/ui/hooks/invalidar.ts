import type { QueryClient } from "@tanstack/react-query";
import { chavesInvalidadas, chavesSoAdmin, type Gatilho, type OpcoesEndpoint } from "../../nucleo";

/** Aplica a regra de invalidacao do nucleo para `gatilho` (mutacao ou evento). */
export async function invalidarApos(cliente: QueryClient, gatilho: Gatilho): Promise<void> {
  await Promise.all(
    chavesInvalidadas(gatilho).map((queryKey) => cliente.invalidateQueries({ queryKey })),
  );
}

/** A pessoa deixou de ser admin: tira do cache tudo o que so o admin ve (pessoas, convites). */
export function removerDadosDeAdmin(cliente: QueryClient): void {
  for (const queryKey of chavesSoAdmin()) {
    cliente.removeQueries({ queryKey });
  }
}

/** `{ signal }` so quando houver (exactOptionalPropertyTypes). */
export function comSinal(signal: AbortSignal | undefined): OpcoesEndpoint {
  return signal === undefined ? {} : { signal };
}
