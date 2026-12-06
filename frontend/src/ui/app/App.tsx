import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, lazy, Suspense, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import {
  createBrowserRouter,
  createRoutesFromElements,
  Link,
  Route,
  RouterProvider,
} from "react-router";
import {
  type ArmazenamentoLocal,
  type ArmazenamentoTema,
  type ClienteApi,
  ehSessaoPerdida,
  type Saude,
} from "../../nucleo";
import { transicaoDePaginaDisponivel } from "../componentes/presenca";
import { useEu, useSaude } from "../hooks";
import { ProvedorAvisos } from "./avisos";
import { Casca } from "./Casca";
import { criarClienteConsultas } from "./consultas";
import { ContextoCliente } from "./contexto";
import { ErroDaApp } from "./ErroDaApp";
import type { PropsIndicadorSaude } from "./IndicadorSaude";
import { ProvedorMenu } from "./menu";
import { useOffline } from "./online";
import { type ControladorPwa, ProvedorPwa } from "./pwa";
import { ProvedorEncerrar, useCacheLimpoNaTelaPublica, useGuardaSessao } from "./sessao";
import { ProvedorTema } from "./tema";

// Cada rota carrega sob demanda (RNF-03).
const Painel = lazy(() => import("../telas/painel"));
const Transacoes = lazy(() => import("../telas/transacoes"));
const Importar = lazy(() => import("../telas/importar"));
const Categorias = lazy(() => import("../telas/categorias"));
const Mercado = lazy(() => import("../telas/mercado"));
const Conta = lazy(() => import("../telas/conta"));
const Pessoas = lazy(() => import("../telas/pessoas"));
// Telas publicas (fora da casca): um pedaco so, baixado quando alguma delas abre.
const telasAcesso = () => import("../telas/acesso");
const Entrar = lazy(() => telasAcesso().then((m) => ({ default: m.Entrar })));
const PrimeiroAcesso = lazy(() => telasAcesso().then((m) => ({ default: m.PrimeiroAcesso })));
const AceitarConvite = lazy(() => telasAcesso().then((m) => ({ default: m.AceitarConvite })));
const Redefinir = lazy(() => telasAcesso().then((m) => ({ default: m.Redefinir })));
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
/** Saude fixa vinda das props (testes); `undefined` = consultar `/saude`. */
const ContextoSaudeFixa = createContext<PropsIndicadorSaude | undefined>(undefined);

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

/**
 * Area autenticada: a casca aparece logo (sem esperar `/eu`, para nao atrasar a tela) e
 * qualquer 401 leva a Entrar. As consultas da casca (`/saude`, `/eu`) so rodam aqui dentro,
 * nunca nas telas publicas.
 */
function AreaAutenticada() {
  const encerrar = useGuardaSessao();
  const eu = useEu();
  const saudeFixa = useContext(ContextoSaudeFixa);
  // Sem sessao, nada da casca aparece: espera `/eu` e a guarda leva a Entrar (ou ao
  // primeiro acesso). Erro que nao e de sessao (servidor fora) mostra a casca, e cada tela
  // explica o proprio erro. Sem rede, o `/eu` fica pausado ou em retentativa (nem sucesso
  // nem erro): o PWA aberto offline mostra a casca com o aviso "Sem conexao" em vez de
  // esperar; quando a rede volta, o `/eu` sai e um 401 ainda leva a Entrar.
  const offline = useOffline();
  const semRede = eu.isPending && (offline || eu.fetchStatus === "paused");
  if ((eu.isPending && !semRede) || (eu.isError && ehSessaoPerdida(eu.error))) {
    return <CarregandoPublica />;
  }
  return (
    <ProvedorEncerrar value={encerrar}>
      <ProvedorSaude fixa={saudeFixa}>
        <CascaDaApp />
      </ProvedorSaude>
    </ProvedorEncerrar>
  );
}

function CarregandoPublica() {
  return (
    <main className="carregando-publica">
      <p role="status">Carregando…</p>
    </main>
  );
}

/** Tela publica carregada sob demanda, fora da casca. */
function Publica({ children }: { readonly children: React.ReactNode }) {
  useCacheLimpoNaTelaPublica();
  return <Suspense fallback={<CarregandoPublica />}>{children}</Suspense>;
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

/**
 * Rotas da app. A raiz tem `errorElement` em PT-BR (erro de render ou de tela lazy).
 * As telas de acesso ficam fora da casca; todo o resto exige sessao.
 */
export function criarRotas() {
  return createRoutesFromElements(
    <Route errorElement={<ErroDaApp />}>
      <Route
        path="entrar"
        element={
          <Publica>
            <Entrar />
          </Publica>
        }
      />
      <Route
        path="primeiro-acesso"
        element={
          <Publica>
            <PrimeiroAcesso />
          </Publica>
        }
      />
      <Route
        path="convite"
        element={
          <Publica>
            <AceitarConvite />
          </Publica>
        }
      />
      <Route
        path="redefinir"
        element={
          <Publica>
            <Redefinir />
          </Publica>
        }
      />
      <Route element={<AreaAutenticada />}>
        <Route index element={<Painel />} />
        <Route path="transacoes" element={<Transacoes />} />
        <Route path="importar" element={<Importar />} />
        <Route path="categorias" element={<Categorias />} />
        <Route path="mercado" element={<Mercado />} />
        <Route path="conta" element={<Conta />} />
        <Route path="pessoas" element={<Pessoas />} />
        {Prancha === null ? null : <Route path="estilo" element={<Prancha />} />}
        <Route path="*" element={<NaoEncontrado />} />
      </Route>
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
                <ContextoSaudeFixa.Provider value={saude}>
                  {roteador === null ? null : (
                    <RouterProvider router={roteador} flushSync={sincronizar} />
                  )}
                </ContextoSaudeFixa.Provider>
              </ProvedorAvisos>
            </ProvedorPwa>
          </ProvedorMenu>
        </ProvedorTema>
      </QueryClientProvider>
    </ContextoCliente.Provider>
  );
}
