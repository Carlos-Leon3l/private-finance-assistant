import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type ArmazenamentoTema,
  gravarPreferenciaTema,
  lerPreferenciaTema,
  obterArmazenamento,
  resolverTema,
  type Tema,
  type TemaEfetivo,
} from "../../nucleo";

interface ValorTema {
  readonly tema: Tema;
  readonly efetivo: TemaEfetivo;
  readonly definirTema: (tema: Tema) => void;
}

const ContextoTema = createContext<ValorTema | null>(null);

const CONSULTA_ESCURO = "(prefers-color-scheme: dark)";

function consultaEscuro(): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(CONSULTA_ESCURO)
    : null;
}

function assinarSistema(avisar: () => void): () => void {
  const mql = consultaEscuro();
  mql?.addEventListener("change", avisar);
  return () => mql?.removeEventListener("change", avisar);
}

const sistemaEhEscuro = () => consultaEscuro()?.matches ?? false;

function armazenamentoPadrao(): ArmazenamentoTema | null {
  return obterArmazenamento(() => window.localStorage);
}

export interface PropsProvedorTema {
  readonly children: ReactNode;
  /** Testes injetam um armazenamento falso; `null` = sem armazenamento (modo privado). */
  readonly armazenamento?: ArmazenamentoTema | null;
}

/**
 * Mantem a preferencia (nucleo/tema.ts) e o atributo `data-tema` do <html>. A 1a aplicacao
 * acontece antes do React, em public/tema-inicial.js; aqui so sincronizamos as mudancas.
 */
export function ProvedorTema({ children, armazenamento }: PropsProvedorTema) {
  const [store] = useState(() =>
    armazenamento === undefined ? armazenamentoPadrao() : armazenamento,
  );
  const [tema, setTema] = useState<Tema>(() => lerPreferenciaTema(store));
  const escuro = useSyncExternalStore(assinarSistema, sistemaEhEscuro, () => false);

  useLayoutEffect(() => {
    document.documentElement.dataset.tema = tema;
  }, [tema]);

  const definirTema = useCallback(
    (novo: Tema) => {
      setTema(novo);
      gravarPreferenciaTema(store, novo);
    },
    [store],
  );

  const valor = useMemo(
    () => ({ tema, efetivo: resolverTema(tema, escuro), definirTema }),
    [tema, escuro, definirTema],
  );
  return <ContextoTema.Provider value={valor}>{children}</ContextoTema.Provider>;
}

export function useTema(): ValorTema {
  const valor = useContext(ContextoTema);
  if (valor === null) {
    throw new Error("useTema fora de <ProvedorTema>");
  }
  return valor;
}
