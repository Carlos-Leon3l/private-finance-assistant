import type { ReactNode } from "react";
import estilos from "./Aviso.module.css";
import { Icone, type NomeIcone } from "./Icone";

export type TomAviso = "info" | "sucesso" | "alerta" | "erro";

const ICONE: Record<TomAviso, NomeIcone> = {
  info: "info",
  sucesso: "check",
  alerta: "alerta",
  erro: "alerta",
};

export interface PropsAviso {
  readonly tom?: TomAviso;
  readonly children: ReactNode;
  /** Mostra o botao de dispensar. */
  readonly onFechar?: () => void;
  /** Toast: flutua acima da navegacao, no canto (PC) ou no rodape (celular). */
  readonly flutuante?: boolean;
  /**
   * `false` quando o aviso e inserido numa regiao viva que ja existe (ex.: RegiaoAvisos da
   * casca): leitores de tela so anunciam o que entra numa regiao montada ANTES.
   */
  readonly anunciar?: boolean;
}

/**
 * Aviso em linha ou toast. role="status" (educado): nao interrompe o leitor de tela.
 * Erros que bloqueiam usam ErroComRetentativa (role="alert").
 */
export function Aviso({
  tom = "info",
  children,
  onFechar,
  flutuante = false,
  anunciar = true,
}: PropsAviso) {
  return (
    <div
      role={anunciar ? "status" : undefined}
      className={[estilos.aviso, estilos[tom], flutuante ? estilos.flutuante : ""].join(" ")}
    >
      <Icone nome={ICONE[tom]} tamanho={20} className={estilos.icone} />
      <div className={estilos.texto}>{children}</div>
      {onFechar === undefined ? null : (
        <button type="button" className={estilos.fechar} onClick={onFechar}>
          <Icone nome="fechar" tamanho={18} />
          <span className="visualmente-oculto">Dispensar aviso</span>
        </button>
      )}
    </div>
  );
}

export interface PropsBannerOffline {
  readonly offline: boolean;
}

/**
 * Faixa enquanto o navegador estiver sem rede. A regiao viva fica sempre montada (vazia
 * quando online) para a mensagem ser anunciada quando entrar.
 */
export function BannerOffline({ offline }: PropsBannerOffline) {
  return (
    <div role="status" className={estilos.regiaoBanner}>
      {offline ? (
        <p className={estilos.banner}>
          <Icone nome="offline" tamanho={18} />
          <span>
            <strong>Sem conexão.</strong> Mostrando o que já foi carregado; ações ficam pausadas.
          </span>
        </p>
      ) : null}
    </div>
  );
}

export interface PropsRegiaoAvisos {
  readonly children?: ReactNode;
}

/**
 * Regiao viva PERSISTENTE dos toasts (role="status"): montada vazia junto com a casca; os
 * avisos entram depois (com `anunciar={false}`), e so assim o leitor de tela os anuncia.
 */
export function RegiaoAvisos({ children }: PropsRegiaoAvisos) {
  return (
    <div role="status" aria-live="polite" className={estilos.regiaoAvisos}>
      {children}
    </div>
  );
}
