import type { QueryClient } from "@tanstack/react-query";
import { chavesInvalidadas, type Gatilho, type OpcoesEndpoint } from "../../nucleo";

/** Aplica a regra de invalidacao do nucleo para `gatilho` (mutacao ou evento). */
export async function invalidarApos(cliente: QueryClient, gatilho: Gatilho): Promise<void> {
  await Promise.all(
    chavesInvalidadas(gatilho).map((queryKey) => cliente.invalidateQueries({ queryKey })),
  );
}

/** `{ signal }` so quando houver (exactOptionalPropertyTypes). */
export function comSinal(signal: AbortSignal | undefined): OpcoesEndpoint {
  return signal === undefined ? {} : { signal };
}
