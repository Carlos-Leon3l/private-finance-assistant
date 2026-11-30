import { type ReactNode, useId, useRef } from "react";
import { createPortal } from "react-dom";
import estilos from "./Folha.module.css";
import { usePrenderFoco } from "./foco";
import { Icone } from "./Icone";
import { useInerteNaSaida, usePresenca } from "./presenca";

export interface PropsFolha {
  readonly aberta: boolean;
  readonly onFechar: () => void;
  readonly titulo: string;
  readonly descricao?: string;
  readonly children: ReactNode;
  /** Acoes fixas no pe da folha (ex.: Salvar / Cancelar). */
  readonly rodape?: ReactNode;
}

/**
 * Folha modal: sobe de baixo no celular (bottom sheet) e vira painel lateral a direita
 * a partir de 1024 px. Foco preso, Esc fecha, clique no veu fecha, foco volta ao fechar.
 * Entra e sai animada (usePresenca): ao fechar o foco volta na hora e a folha termina de
 * descer/deslizar sem aceitar foco nem clique; com movimento reduzido some na hora.
 */
export function Folha({ aberta, onFechar, titulo, descricao, children, rodape }: PropsFolha) {
  const ref = useRef<HTMLDivElement>(null);
  const camada = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const idDescricao = useId();
  const onKeyDown = usePrenderFoco(aberta, ref, onFechar);
  const { montado, fase } = usePresenca(aberta, ref);
  useInerteNaSaida(camada, fase);

  if (!montado) {
    return null;
  }
  return createPortal(
    <div
      ref={camada}
      className={estilos.camada}
      data-fase={fase}
      aria-hidden={fase === "saindo" ? true : undefined}
    >
      <div className={estilos.veu} aria-hidden="true" onClick={onFechar} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={descricao === undefined ? undefined : idDescricao}
        tabIndex={-1}
        className={estilos.folha}
        onKeyDown={onKeyDown}
      >
        <span className={estilos.alca} aria-hidden="true" />
        <div className={estilos.cabecalho}>
          <div>
            <h2 id={idTitulo} className={estilos.titulo}>
              {titulo}
            </h2>
            {descricao === undefined ? null : (
              <p id={idDescricao} className={estilos.descricao}>
                {descricao}
              </p>
            )}
          </div>
          <button type="button" className={estilos.fechar} onClick={onFechar}>
            <Icone nome="fechar" />
            <span className="visualmente-oculto">Fechar</span>
          </button>
        </div>
        <div className={estilos.corpo}>{children}</div>
        {rodape === undefined ? null : <div className={estilos.rodape}>{rodape}</div>}
      </div>
    </div>,
    document.body,
  );
}
