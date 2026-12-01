import { useCallback, useEffect, useRef, useState } from "react";
import { ehErroApi } from "../../../nucleo";
import type { ErroComCodigo } from "../../../nucleo/dominio/categorias";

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
