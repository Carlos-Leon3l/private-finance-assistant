import { type ClienteApi, criarCliente } from "../../src/nucleo";

/** Usuario da sessao (ficticio) para testes da casca sem servidor. */
export const EU_FICTICIO = { id: 1, login: "ana", nome: "Ana", papel: "admin" } as const;

/**
 * Cliente sem servidor: `/eu` responde com uma sessao ficticia (a casca so aparece com
 * sessao) e qualquer outra rota falha na hora como erro de rede.
 */
export function clienteComSessao(): ClienteApi {
  const fetchFalso: typeof fetch = async (entrada) => {
    const url = typeof entrada === "string" ? entrada : entrada.toString();
    if (new URL(url, "http://localhost").pathname === "/api/v1/eu") {
      return new Response(JSON.stringify(EU_FICTICIO), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    throw new TypeError("sem servidor no teste");
  };
  return criarCliente({ fetch: fetchFalso });
}
