import { createContext, type ReactNode, useContext, useState, useSyncExternalStore } from "react";

/**
 * Registro do Service Worker (`/sw.js`, RF-08) e aviso de nova versao disponivel.
 * Mora em `ui/app/`: o `nucleo/` continua sem tocar em `navigator` nem `window`.
 * Nenhum erro de registro vai para o console (`noConsole`, RNF-01): sem SW o site funciona igual.
 */
export interface ControladorPwa {
  readonly disponivel: () => boolean;
  readonly assinar: (ouvinte: () => void) => () => void;
  readonly atualizar: () => void;
}

const INATIVO: ControladorPwa = {
  disponivel: () => false,
  assinar: () => () => undefined,
  atualizar: () => undefined,
};

export interface OpcoesServiceWorker {
  readonly container?: ServiceWorkerContainer | undefined;
  readonly caminhoSw?: string;
  readonly recarregar?: () => void;
}

export function iniciarServiceWorker(opcoes: OpcoesServiceWorker = {}): ControladorPwa {
  const container =
    opcoes.container ??
    (typeof navigator !== "undefined" && "serviceWorker" in navigator
      ? navigator.serviceWorker
      : undefined);
  if (container === undefined) {
    return INATIVO;
  }
  const caminhoSw = opcoes.caminhoSw ?? "/sw.js";
  const recarregar = opcoes.recarregar ?? (() => window.location.reload());

  let aguardando: ServiceWorker | null = null;
  const ouvintes = new Set<() => void>();
  let recarregando = false;

  const notificar = () => {
    for (const fn of ouvintes) {
      fn();
    }
  };

  const marcarAguardando = (sw: ServiceWorker | null) => {
    if (sw !== null && sw !== aguardando) {
      aguardando = sw;
      sw.addEventListener("statechange", () => {
        if ((sw.state === "activated" || sw.state === "redundant") && aguardando === sw) {
          aguardando = null;
          notificar();
        }
      });
      notificar();
    }
  };

  const observarInstalacao = (instalando: ServiceWorker | null) => {
    if (instalando === null) {
      return;
    }
    instalando.addEventListener("statechange", () => {
      // So avisa quando ja havia um SW controlando a pagina (atualizacao, nao 1a instalacao).
      if (instalando.state === "installed" && container.controller !== null) {
        marcarAguardando(instalando);
      }
    });
  };

  void container
    .register(caminhoSw, { scope: "/" })
    .then((registro) => {
      if (registro.waiting !== null && container.controller !== null) {
        marcarAguardando(registro.waiting);
      }
      observarInstalacao(registro.installing);
      registro.addEventListener("updatefound", () => {
        observarInstalacao(registro.installing);
      });
    })
    .catch(() => {
      // Navegador privado ou SW bloqueado: o app segue funcionando online sem SW.
    });

  return {
    disponivel: () => aguardando !== null,
    assinar: (ouvinte) => {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },
    atualizar: () => {
      if (aguardando === null) {
        return;
      }
      container.addEventListener(
        "controllerchange",
        () => {
          if (!recarregando) {
            recarregando = true;
            recarregar();
          }
        },
        { once: true },
      );
      aguardando.postMessage("atualizar");
    },
  };
}

const ContextoPwa = createContext<ControladorPwa>(INATIVO);

export function ProvedorPwa({
  controlador,
  children,
}: {
  readonly controlador?: ControladorPwa | undefined;
  readonly children: ReactNode;
}) {
  return <ContextoPwa.Provider value={controlador ?? INATIVO}>{children}</ContextoPwa.Provider>;
}

export function useAtualizacaoPwa() {
  const pwa = useContext(ContextoPwa);
  const disponivel = useSyncExternalStore(pwa.assinar, pwa.disponivel, () => false);
  const [dispensada, setDispensada] = useState(false);
  if (!disponivel && dispensada) {
    setDispensada(false);
  }
  return {
    visivel: disponivel && !dispensada,
    atualizar: pwa.atualizar,
    dispensar: () => setDispensada(true),
  };
}
