import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Aviso, RegiaoAvisos, type TomAviso } from "../componentes/Aviso";

/** Tempo ate um toast sumir sozinho (o usuario tambem pode dispensar). */
export const DURACAO_AVISO_MS = 6000;

interface AvisoAtivo {
  readonly id: number;
  readonly tom: TomAviso;
  readonly mensagem: string;
}

interface ValorAvisos {
  readonly mostrar: (mensagem: string, tom?: TomAviso) => void;
  readonly dispensar: (id: number) => void;
  readonly avisos: readonly AvisoAtivo[];
}

const ContextoAvisos = createContext<ValorAvisos | null>(null);

export function ProvedorAvisos({ children }: { readonly children: ReactNode }) {
  const [avisos, setAvisos] = useState<readonly AvisoAtivo[]>([]);
  const proximo = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dispensar = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setAvisos((atuais) => atuais.filter((a) => a.id !== id));
  }, []);

  const mostrar = useCallback(
    (mensagem: string, tom: TomAviso = "sucesso") => {
      const id = proximo.current++;
      // No maximo 3 na tela: o mais antigo sai.
      setAvisos((atuais) => [...atuais.slice(-2), { id, tom, mensagem }]);
      timers.current.set(
        id,
        window.setTimeout(() => dispensar(id), DURACAO_AVISO_MS),
      );
    },
    [dispensar],
  );

  useEffect(() => {
    const ativos = timers.current;
    return () => {
      for (const t of ativos.values()) {
        window.clearTimeout(t);
      }
    };
  }, []);

  const valor = useMemo(() => ({ mostrar, dispensar, avisos }), [mostrar, dispensar, avisos]);
  return <ContextoAvisos.Provider value={valor}>{children}</ContextoAvisos.Provider>;
}

export function useAvisos(): Pick<ValorAvisos, "mostrar" | "dispensar"> {
  const valor = useContext(ContextoAvisos);
  if (valor === null) {
    throw new Error("useAvisos fora de <ProvedorAvisos>");
  }
  return valor;
}

/** Desenha os toasts dentro da regiao viva persistente (montada pela casca). */
export function AvisosDaCasca() {
  const valor = useContext(ContextoAvisos);
  return (
    <RegiaoAvisos>
      {(valor?.avisos ?? []).map((a) => (
        <Aviso
          key={a.id}
          tom={a.tom}
          flutuante
          anunciar={false}
          onFechar={() => valor?.dispensar(a.id)}
        >
          {a.mensagem}
        </Aviso>
      ))}
    </RegiaoAvisos>
  );
}
