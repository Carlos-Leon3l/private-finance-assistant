/**
 * Guarda de sessao (Fase 3a, RF-12): um 401 em QUALQUER consulta ou mutacao limpa o cache
 * e leva a tela Entrar, guardando a rota atual em `?volta=`. Sair faz o mesmo (sem volta).
 *
 * Todo fim de sessao (401, Sair, Sair de todos) passa por `encerrar`, uma unica vez: assim
 * os 401 que chegam depois (consultas ainda em voo) nao disparam uma segunda navegacao.
 *
 * A sessao e so o cookie HttpOnly: nada e lido nem gravado no armazenamento do navegador.
 */
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { caminhoEntrar, chaves, ehErroApi, ehSessaoPerdida } from "../../nucleo";
import { useEncerrarSessao, useEndpoints } from "../hooks";
import { useAvisos } from "./avisos";

type Navegar = ReturnType<typeof useNavigate>;

/** Limpa o cache (dados da pessoa anterior) e so entao navega. */
export function limparEIr(qc: QueryClient, navegar: Navegar, destino: string): void {
  qc.clear();
  void navegar(destino, { replace: true });
}

type Encerrar = (destino: string) => void;

const ContextoEncerrar = createContext<Encerrar | null>(null);
export const ProvedorEncerrar = ContextoEncerrar.Provider;

/**
 * Instala a guarda (fica montada dentro da casca autenticada) e devolve `encerrar`:
 * observa o cache de consultas e de mutacoes e, no primeiro erro de sessao perdida, vai
 * para `/entrar?volta=<rota atual>`.
 */
export function useGuardaSessao(): Encerrar {
  const qc = useQueryClient();
  const api = useEndpoints();
  const navegar = useNavigate();
  const local = useLocation();
  const atual = useRef(local);
  atual.current = local;
  const encerrado = useRef(false);

  const encerrar = useCallback<Encerrar>(
    (destino) => {
      if (encerrado.current) {
        return;
      }
      encerrado.current = true;
      limparEIr(qc, navegar, destino);
    },
    [qc, navegar],
  );

  useEffect(() => {
    let relogio: number | undefined;
    let vivo = true;
    const tratar = (erro: unknown) => {
      if (encerrado.current || relogio !== undefined || !ehSessaoPerdida(erro)) {
        return;
      }
      const { pathname, search } = atual.current;
      // Fora do ciclo de notificacao do cache (limpar dentro dele e arriscado). Instalacao
      // ainda sem admin vai direto ao primeiro acesso; na duvida, Entrar.
      relogio = window.setTimeout(async () => {
        let destino = caminhoEntrar(pathname + search);
        try {
          if (!(await api.estadoAcesso()).configurado) {
            destino = "/primeiro-acesso";
          }
        } catch {
          // Sem resposta: Entrar decide de novo ao abrir.
        }
        if (vivo) {
          encerrar(destino);
        }
      });
    };
    const pararConsultas = qc.getQueryCache().subscribe((evento) => {
      if (evento.type === "updated" && evento.action.type === "error") {
        tratar(evento.action.error);
      }
    });
    const pararMutacoes = qc.getMutationCache().subscribe((evento) => {
      if (evento.type === "updated" && evento.action.type === "error") {
        tratar(evento.action.error);
      }
    });
    // Erro que chegou antes da inscricao (ex.: a consulta de uma tela que montou primeiro).
    for (const consulta of qc.getQueryCache().getAll()) {
      tratar(consulta.state.error);
    }
    return () => {
      vivo = false;
      pararConsultas();
      pararMutacoes();
      window.clearTimeout(relogio);
    };
  }, [qc, api, encerrar]);

  return encerrar;
}

/** Fim de sessao pela guarda (ou, fora dela, limpar e navegar direto). */
export function useEncerrar(): Encerrar {
  const daGuarda = useContext(ContextoEncerrar);
  const qc = useQueryClient();
  const navegar = useNavigate();
  return useCallback<Encerrar>(
    (destino) => (daGuarda === null ? limparEIr(qc, navegar, destino) : daGuarda(destino)),
    [daGuarda, qc, navegar],
  );
}

/**
 * Ao abrir uma tela publica, descarta o que restou do cache (consultas que uma tela da
 * casca ainda remontou entre o "limpar" e a navegacao). So o estado publico fica.
 */
export function useCacheLimpoNaTelaPublica(): void {
  const qc = useQueryClient();
  useLayoutEffect(() => {
    const [publica] = chaves.acesso();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== publica });
    qc.getMutationCache().clear();
  }, [qc]);
}

/** "Sair": encerra a sessao, limpa o cache e vai para Entrar. 401 tambem conta como saida. */
export function useSairDaConta(): { readonly sair: () => void; readonly saindo: boolean } {
  const encerrar = useEncerrar();
  const { mostrar } = useAvisos();
  const encerrarSessao = useEncerrarSessao();
  const { mutate } = encerrarSessao;
  const sair = useCallback(() => {
    mutate(
      {},
      {
        onSuccess: () => encerrar("/entrar"),
        onError: (erro) => {
          if (ehSessaoPerdida(erro)) {
            encerrar("/entrar");
            return;
          }
          mostrar(
            ehErroApi(erro) ? erro.mensagem : "Não consegui sair agora. Tente de novo.",
            "erro",
          );
        },
      },
    );
  }, [mutate, encerrar, mostrar]);
  return { sair, saindo: encerrarSessao.isPending };
}
