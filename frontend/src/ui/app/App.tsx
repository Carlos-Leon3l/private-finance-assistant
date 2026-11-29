import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, useState } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router";
import type { ArmazenamentoTema, ClienteApi } from "../../nucleo";
import { ProvedorAvisos } from "./avisos";
import { Casca } from "./Casca";
import { criarClienteConsultas } from "./consultas";
import { ContextoCliente } from "./contexto";
import type { PropsIndicadorSaude } from "./IndicadorSaude";
import { ProvedorTema } from "./tema";

// Cada rota carrega sob demanda (RNF-03).
const Painel = lazy(() => import("../telas/painel"));
const Transacoes = lazy(() => import("../telas/transacoes"));
const Importar = lazy(() => import("../telas/importar"));
const Categorias = lazy(() => import("../telas/categorias"));
// Prancha de estilo: so em dev. No build de producao o import some (codigo morto).
const Prancha = import.meta.env.DEV ? lazy(() => import("./prancha/Prancha")) : null;

/** Ate a #13 ligar ao GET /saude, o indicador fica em "verificando". */
const SAUDE_PROVISORIA: PropsIndicadorSaude = {
  ia: "desconhecida",
  pendentes: 0,
  estado: "carregando",
};

function NaoEncontrado() {
  return (
    <div>
      <h1>Página não encontrada</h1>
      <p>
        Esse endereço não existe. <Link to="/">Voltar ao painel</Link>
      </p>
    </div>
  );
}

export interface PropsApp {
  readonly cliente: ClienteApi;
  /** Opcional: testes injetam um QueryClient proprio. */
  readonly consultas?: QueryClient;
  /** Opcional: testes injetam o armazenamento do tema. */
  readonly armazenamentoTema?: ArmazenamentoTema | null;
  /** Estado de saude mostrado no cabecalho (a #13 alimenta a partir de /saude). */
  readonly saude?: PropsIndicadorSaude;
}

export function App({ cliente, consultas, armazenamentoTema, saude }: PropsApp) {
  const [clienteConsultas] = useState(() => consultas ?? criarClienteConsultas());
  return (
    <ContextoCliente.Provider value={cliente}>
      <QueryClientProvider client={clienteConsultas}>
        <ProvedorTema
          {...(armazenamentoTema === undefined ? {} : { armazenamento: armazenamentoTema })}
        >
          <ProvedorAvisos>
            <BrowserRouter>
              <Routes>
                <Route element={<Casca saude={saude ?? SAUDE_PROVISORIA} />}>
                  <Route index element={<Painel />} />
                  <Route path="transacoes" element={<Transacoes />} />
                  <Route path="importar" element={<Importar />} />
                  <Route path="categorias" element={<Categorias />} />
                  {Prancha === null ? null : <Route path="estilo" element={<Prancha />} />}
                  <Route path="*" element={<NaoEncontrado />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </ProvedorAvisos>
        </ProvedorTema>
      </QueryClientProvider>
    </ContextoCliente.Provider>
  );
}
