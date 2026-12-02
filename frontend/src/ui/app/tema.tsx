import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type ArmazenamentoTema,
  CHAVE_TEMA,
  ehTema,
  gravarPreferenciaTema,
  lerPreferenciaTema,
  obterArmazenamento,
  resolverTema,
  type Tema,
  type TemaEfetivo,
} from "../../nucleo";
import { aplicarCorDaBarra } from "./cor-da-barra";

interface ValorTema {
  readonly tema: Tema;
  readonly efetivo: TemaEfetivo;
  readonly definirTema: (tema: Tema) => void;
  /** `false` quando o navegador nao deixa gravar (modo privado, storage bloqueado). */
  readonly salvo: boolean;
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

  const [salvo, setSalvo] = useState(() => store !== null);

  useLayoutEffect(() => {
    document.documentElement.dataset.tema = tema;
    aplicarCorDaBarra(tema);
  }, [tema]);

  // Outra aba trocou o tema: acompanha (o evento `storage` so dispara nas OUTRAS abas).
  useEffect(() => {
    const aoMudar = (evento: StorageEvent) => {
      // key === null: outra aba limpou o armazenamento; volta ao padrao.
      if (evento.key === null) {
        setTema("sistema");
      } else if (evento.key === CHAVE_TEMA) {
        setTema(ehTema(evento.newValue) ? evento.newValue : "sistema");
      }
    };
    window.addEventListener("storage", aoMudar);
    return () => window.removeEventListener("storage", aoMudar);
  }, []);

  const definirTema = useCallback(
    (novo: Tema) => {
      setTema(novo);
      setSalvo(gravarPreferenciaTema(store, novo));
    },
    [store],
  );

  const valor = useMemo(
    () => ({ tema, efetivo: resolverTema(tema, escuro), definirTema, salvo }),
    [tema, escuro, definirTema, salvo],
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
