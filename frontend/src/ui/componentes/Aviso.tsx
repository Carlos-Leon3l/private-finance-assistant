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
}

/**
 * Aviso em linha ou toast. role="status" (educado): nao interrompe o leitor de tela.
 * Erros que bloqueiam usam ErroComRetentativa (role="alert").
 */
export function Aviso({ tom = "info", children, onFechar, flutuante = false }: PropsAviso) {
  return (
    <div
      role="status"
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

/** Faixa fixa enquanto o navegador estiver sem rede (o site e local, mas a API pode cair). */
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
