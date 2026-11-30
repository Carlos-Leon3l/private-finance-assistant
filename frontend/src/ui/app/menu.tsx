import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  type ArmazenamentoLocal,
  CHAVE_MENU,
  type EstadoMenu,
  ehEstadoMenu,
  gravarPreferenciaMenu,
  lerPreferenciaMenu,
  MENU_PADRAO,
  obterArmazenamento,
} from "../../nucleo";

interface ValorMenu {
  readonly menu: EstadoMenu;
  readonly recolhido: boolean;
  readonly alternarMenu: () => void;
  /** `false` quando o navegador nao deixa gravar a preferencia. */
  readonly salvo: boolean;
}

const ContextoMenu = createContext<ValorMenu | null>(null);

function armazenamentoPadrao(): ArmazenamentoLocal | null {
  return obterArmazenamento(() => window.localStorage);
}

export interface PropsProvedorMenu {
  readonly children: ReactNode;
  /** Testes injetam um armazenamento falso; `null` = sem armazenamento (modo privado). */
  readonly armazenamento?: ArmazenamentoLocal | null;
}

/**
 * Barra lateral retratil (so >= 1024 px; o CSS ignora o atributo abaixo disso). Mantem a
 * preferencia (nucleo/preferencias.ts) e `data-menu` no <html>. A 1a aplicacao acontece
 * antes do React, em public/tema-inicial.js; aqui so sincronizamos as mudancas.
 */
export function ProvedorMenu({ children, armazenamento }: PropsProvedorMenu) {
  const [store] = useState(() =>
    armazenamento === undefined ? armazenamentoPadrao() : armazenamento,
  );
  const [menu, setMenu] = useState<EstadoMenu>(() => lerPreferenciaMenu(store));
  const [salvo, setSalvo] = useState(() => store !== null);

  useLayoutEffect(() => {
    document.documentElement.dataset.menu = menu;
  }, [menu]);

  // Outra aba mudou o menu: acompanha.
  useEffect(() => {
    const aoMudar = (evento: StorageEvent) => {
      if (evento.key === CHAVE_MENU) {
        setMenu(ehEstadoMenu(evento.newValue) ? evento.newValue : MENU_PADRAO);
      }
    };
    window.addEventListener("storage", aoMudar);
    return () => window.removeEventListener("storage", aoMudar);
  }, []);

  const alternarMenu = useCallback(() => {
    const novo: EstadoMenu = menu === "recolhido" ? "expandido" : "recolhido";
    setMenu(novo);
    setSalvo(gravarPreferenciaMenu(store, novo));
  }, [menu, store]);

  const valor = useMemo(
    () => ({ menu, recolhido: menu === "recolhido", alternarMenu, salvo }),
    [menu, alternarMenu, salvo],
  );
  return <ContextoMenu.Provider value={valor}>{children}</ContextoMenu.Provider>;
}

export function useMenu(): ValorMenu {
  const valor = useContext(ContextoMenu);
  if (valor === null) {
    throw new Error("useMenu fora de <ProvedorMenu>");
  }
  return valor;
}
