import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, lazy, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Link,
  Route,
  RouterProvider,
} from "react-router";
import type { ArmazenamentoLocal, ArmazenamentoTema, ClienteApi, Saude } from "../../nucleo";
import { transicaoDePaginaDisponivel } from "../componentes/presenca";
import { useSaude } from "../hooks";
import { ProvedorAvisos } from "./avisos";
import { Casca } from "./Casca";
import { criarClienteConsultas } from "./consultas";
import { ContextoCliente } from "./contexto";
import { ErroDaApp } from "./ErroDaApp";
import type { PropsIndicadorSaude } from "./IndicadorSaude";
import { ProvedorMenu } from "./menu";
import { type ControladorPwa, ProvedorPwa } from "./pwa";
import { ProvedorTema } from "./tema";

// Cada rota carrega sob demanda (RNF-03).
const Painel = lazy(() => import("../telas/painel"));
const Transacoes = lazy(() => import("../telas/transacoes"));
const Importar = lazy(() => import("../telas/importar"));
const Categorias = lazy(() => import("../telas/categorias"));
const Mercado = lazy(() => import("../telas/mercado"));
// Prancha de estilo: so em dev. No build de producao o import some (codigo morto).
const Prancha = import.meta.env.DEV ? lazy(() => import("./prancha/Prancha")) : null;

const SAUDE_CARREGANDO: PropsIndicadorSaude = {
  ia: "desconhecida",
  pendentes: 0,
  estado: "carregando",
};

export function mapearSaude(
  dados: Saude | undefined,
  carregando: boolean,
  erro: boolean,
): PropsIndicadorSaude {
  if (carregando && dados === undefined) {
    return SAUDE_CARREGANDO;
  }
  if (erro || dados === undefined || dados.banco === "erro") {
    return { ia: "desconhecida", pendentes: 0, estado: "erro" };
  }
  return {
    ia: dados.ia === "online" ? "pronta" : "offline",
    pendentes: dados.tarefas_pendentes,
    estado: "ok",
  };
}

/**
 * Saude vem por contexto: as rotas sao criadas uma vez (roteador de dados, necessario para
 * `viewTransition`), entao a casca le o valor atual daqui em vez de recebe-lo por prop fixa.
 */
const ContextoSaude = createContext<PropsIndicadorSaude>(SAUDE_CARREGANDO);

function ProvedorSaudeVivo({ children }: { readonly children: React.ReactNode }) {
  const consulta = useSaude();
  const valor = mapearSaude(consulta.data, consulta.isPending, consulta.isError);
  return <ContextoSaude.Provider value={valor}>{children}</ContextoSaude.Provider>;
}

function ProvedorSaude({
  fixa,
  children,
}: {
  readonly fixa: PropsIndicadorSaude | undefined;
  readonly children: React.ReactNode;
}) {
  if (fixa !== undefined) {
    return <ContextoSaude.Provider value={fixa}>{children}</ContextoSaude.Provider>;
  }
  return <ProvedorSaudeVivo>{children}</ProvedorSaudeVivo>;
}

function CascaDaApp() {
  return <Casca saude={useContext(ContextoSaude)} />;
}

function NaoEncontrado() {
  return (
    <div>
      <h1>Página não encontrada</h1>
      <p>
        Esse endereço não existe.{" "}
        <Link to="/" viewTransition={transicaoDePaginaDisponivel()}>
          Voltar ao painel
        </Link>
      </p>
    </div>
  );
}

/** `flushSync` no formato que o RouterProvider espera (usado nas View Transitions). */
function sincronizar(fn: () => unknown): undefined {
  flushSync(fn);
}

/** Rotas da app. A raiz tem `errorElement` em PT-BR (erro de render ou de tela lazy). */
export function criarRotas() {
  return createRoutesFromElements(
    <Route element={<CascaDaApp />} errorElement={<ErroDaApp />}>
      <Route index element={<Painel />} />
      <Route path="transacoes" element={<Transacoes />} />
      <Route path="importar" element={<Importar />} />
      <Route path="categorias" element={<Categorias />} />
      <Route path="mercado" element={<Mercado />} />
      {Prancha === null ? null : <Route path="estilo" element={<Prancha />} />}
      <Route path="*" element={<NaoEncontrado />} />
    </Route>,
  );
}

type Roteador = ReturnType<typeof createBrowserRouter>;

/**
 * Cria o roteador num efeito e o descarta (`dispose`, que solta o `popstate`) ao desmontar.
 * Em StrictMode o efeito roda 2x: o 1o roteador e descartado e o estado fica com o 2o, o
 * unico em uso. No 1o render ainda nao ha roteador (um quadro vazio, antes de qualquer tela).
 */
function useRoteador(): Roteador | null {
  const [roteador, setRoteador] = useState<Roteador | null>(null);
  useEffect(() => {
    const novo = createBrowserRouter(criarRotas());
    setRoteador(novo);
    return () => novo.dispose();
  }, []);
  return roteador;
}

export interface PropsApp {
  readonly cliente: ClienteApi;
  /** Opcional: testes injetam um QueryClient proprio. */
  readonly consultas?: QueryClient;
  /** Opcional: testes injetam o armazenamento do tema. */
  readonly armazenamentoTema?: ArmazenamentoTema | null;
  /**
   * Opcional: armazenamento da preferencia do menu lateral. Se omitido e `armazenamentoTema`
   * foi passado, usa o mesmo (sao preferencias do mesmo `localStorage`).
   */
  readonly armazenamentoMenu?: ArmazenamentoLocal | null;
  /** Estado de saude mostrado no cabecalho (alimentado por /saude quando omitido). */
  readonly saude?: PropsIndicadorSaude;
  /** Controlador do Service Worker (em producao vem de iniciarServiceWorker). */
  readonly pwa?: ControladorPwa | undefined;
}

export function App({
  cliente,
  consultas,
  armazenamentoTema,
  armazenamentoMenu,
  saude,
  pwa,
}: PropsApp) {
  const [clienteConsultas] = useState(() => consultas ?? criarClienteConsultas());
  const roteador = useRoteador();
  const menu = armazenamentoMenu === undefined ? armazenamentoTema : armazenamentoMenu;
  return (
    <ContextoCliente.Provider value={cliente}>
      <QueryClientProvider client={clienteConsultas}>
        <ProvedorTema
          {...(armazenamentoTema === undefined ? {} : { armazenamento: armazenamentoTema })}
        >
          <ProvedorMenu {...(menu === undefined ? {} : { armazenamento: menu })}>
            <ProvedorPwa controlador={pwa}>
              <ProvedorAvisos>
                <ProvedorSaude fixa={saude}>
                  {roteador === null ? null : (
                    <RouterProvider router={roteador} flushSync={sincronizar} />
                  )}
                </ProvedorSaude>
              </ProvedorAvisos>
            </ProvedorPwa>
          </ProvedorMenu>
        </ProvedorTema>
      </QueryClientProvider>
    </ContextoCliente.Provider>
  );
}
