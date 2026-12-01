import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ehErroApi, type Mutacao } from "../../../nucleo";
import type { ErroComCodigo } from "../../../nucleo/dominio/categorias";
import { invalidarApos } from "../../hooks";

/**
 * Sinal de cancelamento da tela: tudo que a tela envia e abortado ao sair dela
 * (evita resposta chegando numa tela desmontada). Em StrictMode o efeito roda 2x e a 2a
 * montagem recebe um controlador novo.
 */
export function useSinalDaTela(): () => AbortSignal {
  const controle = useRef<AbortController | null>(null);
  useEffect(() => {
    if (controle.current === null || controle.current.signal.aborted) {
      controle.current = new AbortController();
    }
    const atual = controle.current;
    return () => atual.abort();
  }, []);
  return useCallback(() => {
    if (controle.current === null || controle.current.signal.aborted) {
      controle.current = new AbortController();
    }
    return controle.current.signal;
  }, []);
}

/**
 * Ultimo valor nao nulo: dialogos/folhas continuam mostrando o item durante a animacao de
 * saida, depois que a tela ja limpou o estado.
 */
export function useUltimoNaoNulo<T>(valor: T | null): T | null {
  const [ultimo, setUltimo] = useState<T | null>(valor);
  if (valor !== null && valor !== ultimo) {
    setUltimo(valor);
  }
  return valor ?? ultimo;
}

const ERRO_DESCONHECIDO: ErroComCodigo = {
  status: 0,
  codigo: "desconhecido",
  mensagem: "Algo deu errado. Tente de novo.",
};

/** Normaliza qualquer falha para o formato usado pelas regras do dominio. */
export function comoErro(erro: unknown): ErroComCodigo {
  return ehErroApi(erro) ? erro : ERRO_DESCONHECIDO;
}

/** Cancelado pela propria tela (saiu dela): nao mostra nada. */
export function foiCancelado(erro: ErroComCodigo): boolean {
  return erro.codigo === "cancelado";
}

/** Um envio cancelavel: pela tela (ao sair dela) ou por quem o iniciou (`cancelar`). */
export interface Envio {
  readonly signal: AbortSignal;
  readonly cancelar: () => void;
}

export interface Envios {
  /** Novo envio, ligado ao sinal da tela. */
  readonly novoEnvio: () => Envio;
  /**
   * Trata a falha de um envio. Cancelado (saiu da tela ou clicou em Cancelar): o servidor
   * pode ja ter gravado, entao aplica a MESMA invalidacao do sucesso e devolve `null`
   * (nada a mostrar). Senao devolve o erro normalizado.
   */
  readonly tratarFalha: (erro: unknown, gatilho: Mutacao) => ErroComCodigo | null;
}

export function useEnvios(): Envios {
  const qc = useQueryClient();
  const sinalDaTela = useSinalDaTela();
  const novoEnvio = useCallback((): Envio => {
    const proprio = new AbortController();
    const tela = sinalDaTela();
    if (tela.aborted) {
      proprio.abort();
    } else {
      tela.addEventListener("abort", () => proprio.abort(), { once: true });
    }
    return { signal: proprio.signal, cancelar: () => proprio.abort() };
  }, [sinalDaTela]);
  const tratarFalha = useCallback(
    (erro: unknown, gatilho: Mutacao): ErroComCodigo | null => {
      const e = comoErro(erro);
      if (foiCancelado(e)) {
        void invalidarApos(qc, gatilho);
        return null;
      }
      return e;
    },
    [qc],
  );
  return useMemo(() => ({ novoEnvio, tratarFalha }), [novoEnvio, tratarFalha]);
}

export interface Ocupados {
  readonly tem: (id: number) => boolean;
  /** Marca o id como ocupado; `false` se ja estava (clique repetido: ignorar). */
  readonly marcar: (id: number) => boolean;
  readonly soltar: (id: number) => void;
}

/** Ids com envio em andamento: cada linha fica ocupada sozinha, as outras seguem livres. */
export function useOcupados(): Ocupados {
  const [ids, setIds] = useState<ReadonlySet<number>>(() => new Set());
  const atual = useRef(ids);
  atual.current = ids;
  const marcar = useCallback((id: number) => {
    if (atual.current.has(id)) {
      return false;
    }
    const novo = new Set(atual.current).add(id);
    atual.current = novo;
    setIds(novo);
    return true;
  }, []);
  const soltar = useCallback((id: number) => {
    const novo = new Set(atual.current);
    novo.delete(id);
    atual.current = novo;
    setIds(novo);
  }, []);
  return useMemo(
    () => ({ tem: (id: number) => ids.has(id), marcar, soltar }),
    [ids, marcar, soltar],
  );
}
