import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useState } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import type { ClienteApi } from "../../nucleo";
import { criarClienteConsultas } from "./consultas";
import { ContextoCliente } from "./contexto";

// Cada rota carrega sob demanda (RNF-03).
const Inicio = lazy(() => import("./paginas/Inicio"));

function Carregando() {
  return (
    <p role="status" aria-live="polite">
      Carregando…
    </p>
  );
}

export interface PropsApp {
  readonly cliente: ClienteApi;
  /** Opcional: testes injetam um QueryClient proprio. */
  readonly consultas?: QueryClient;
}

export function App({ cliente, consultas }: PropsApp) {
  const [clienteConsultas] = useState(() => consultas ?? criarClienteConsultas());
  return (
    <ContextoCliente.Provider value={cliente}>
      <QueryClientProvider client={clienteConsultas}>
        <BrowserRouter>
          <Suspense fallback={<Carregando />}>
            <Routes>
              <Route path="/" element={<Inicio />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </QueryClientProvider>
    </ContextoCliente.Provider>
  );
}
