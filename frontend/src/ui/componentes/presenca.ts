import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

const CONSULTA_REDUZIR = "(prefers-reduced-motion: reduce)";

/** `true` se o usuario pediu menos movimento. Sem `matchMedia` (ex.: jsdom) assume `false`. */
export function movimentoReduzido(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia(CONSULTA_REDUZIR).matches
    );
  } catch {
    return false;
  }
}

/**
 * Transicao entre paginas (View Transitions) so quando o navegador suporta e o usuario nao
 * pediu menos movimento. Sem suporte, a navegacao acontece normalmente, sem animacao.
 */
export function transicaoDePaginaDisponivel(): boolean {
  return (
    typeof document !== "undefined" &&
    typeof (document as { startViewTransition?: unknown }).startViewTransition === "function" &&
    !movimentoReduzido()
  );
}

export type FasePresenca = "entrando" | "aberta" | "saindo";

export interface Presenca {
  /** Se a camada deve estar no DOM (continua `true` durante a saida). */
  readonly montado: boolean;
  readonly fase: FasePresenca;
}

/** Folga do timer de seguranca: maior que a animacao mais longa (--duracao-janela). */
export const LIMITE_PRESENCA_MS = 800;

/**
 * Mantem uma camada (Folha, Dialogo) montada enquanto a animacao de SAIDA roda.
 *
 * - abrir: monta ja em "entrando"; vira "aberta" no `animationend` do proprio elemento;
 * - fechar: vai para "saindo" e desmonta no `animationend` do proprio elemento (eventos que
 *   borbulham de filhos sao ignorados) ou, se ele nunca chegar, no timer de seguranca;
 * - reabrir durante a saida cancela a saida;
 * - com `prefers-reduced-motion: reduce`, nao ha fase de saida: desmonta na hora.
 *
 * `ref` aponta para o elemento que anima (o painel), montado enquanto `montado` for `true`.
 */
export function usePresenca(
  aberta: boolean,
  ref: RefObject<HTMLElement | null>,
  limiteMs = LIMITE_PRESENCA_MS,
): Presenca {
  const [anterior, setAnterior] = useState(aberta);
  const [montado, setMontado] = useState(aberta);
  const [fase, setFase] = useState<FasePresenca>(() =>
    aberta && !movimentoReduzido() ? "entrando" : "aberta",
  );

  // Mudou `aberta`: ajusta o estado ainda neste render (sem quadro intermediario).
  if (aberta !== anterior) {
    setAnterior(aberta);
    const reduzido = movimentoReduzido();
    if (aberta) {
      setMontado(true);
      setFase(reduzido ? "aberta" : "entrando");
    } else if (reduzido) {
      setMontado(false);
      setFase("aberta");
    } else {
      setFase("saindo");
    }
  }

  const faseAtual = useRef(fase);
  faseAtual.current = fase;

  // Fim da animacao do proprio elemento.
  useEffect(() => {
    const elemento = ref.current;
    if (!montado || elemento === null) {
      return undefined;
    }
    const aoTerminar = (evento: Event) => {
      if (evento.target !== elemento) {
        return;
      }
      if (faseAtual.current === "saindo") {
        setMontado(false);
        setFase("aberta");
      } else if (faseAtual.current === "entrando") {
        setFase("aberta");
      }
    };
    elemento.addEventListener("animationend", aoTerminar);
    return () => elemento.removeEventListener("animationend", aoTerminar);
  }, [montado, ref]);

  // Timer de seguranca: animacao desligada, aba em segundo plano, CSS que nao carregou...
  useEffect(() => {
    if (!montado || fase === "aberta") {
      return undefined;
    }
    const t = window.setTimeout(() => {
      if (fase === "saindo") {
        setMontado(false);
      }
      setFase("aberta");
    }, limiteMs);
    return () => window.clearTimeout(t);
  }, [montado, fase, limiteMs]);

  return { montado, fase };
}

/**
 * Durante a saida a camada fica `inert` (nao recebe foco nem clique) enquanto termina de
 * sumir; o foco ja voltou para quem abriu.
 */
export function useInerteNaSaida(ref: RefObject<HTMLElement | null>, fase: FasePresenca): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) {
      return;
    }
    if (fase === "saindo") {
      el.setAttribute("inert", "");
    } else {
      el.removeAttribute("inert");
    }
  }, [ref, fase]);
}
