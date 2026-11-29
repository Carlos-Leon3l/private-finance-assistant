import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Botao } from "./Botao";
import estilos from "./Dialogo.module.css";
import { usePrenderFoco } from "./foco";

export interface PropsDialogo {
  readonly aberto: boolean;
  readonly titulo: string;
  readonly descricao: string;
  /** Verbo da acao, ex.: "Excluir regra" (nunca so "OK"). */
  readonly rotuloConfirmar: string;
  readonly rotuloCancelar?: string;
  /** Acao destrutiva: botao de confirmar no estilo perigo. */
  readonly perigo?: boolean;
  /** Confirmacao em andamento: botao desabilitado (sem duplo clique). */
  readonly confirmando?: boolean;
  readonly onConfirmar: () => void;
  readonly onCancelar: () => void;
}

/**
 * Dialogo de confirmacao (alertdialog). O foco inicial vai para "Cancelar" (mais seguro).
 * Clicar fora nao fecha; Esc cancela, exceto durante `confirmando`.
 */
export function Dialogo({
  aberto,
  titulo,
  descricao,
  rotuloConfirmar,
  rotuloCancelar = "Cancelar",
  perigo = false,
  confirmando = false,
  onConfirmar,
  onCancelar,
}: PropsDialogo) {
  const ref = useRef<HTMLDivElement>(null);
  const idTitulo = useId();
  const idDescricao = useId();
  // Enquanto confirma, nem Esc nem "Cancelar" interrompem (a acao ja foi enviada).
  const cancelar = () => {
    if (!confirmando) {
      onCancelar();
    }
  };
  const onKeyDown = usePrenderFoco(aberto, ref, cancelar);

  if (!aberto) {
    return null;
  }
  return createPortal(
    <div className={estilos.camada}>
      <div className={estilos.veu} aria-hidden="true" />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        aria-describedby={idDescricao}
        tabIndex={-1}
        className={estilos.dialogo}
        onKeyDown={onKeyDown}
      >
        <h2 id={idTitulo} className={estilos.titulo}>
          {titulo}
        </h2>
        <p id={idDescricao} className={estilos.descricao}>
          {descricao}
        </p>
        <div className={estilos.acoes}>
          <Botao
            variante="secundario"
            onClick={cancelar}
            aria-disabled={confirmando || undefined}
            data-autofoco=""
          >
            {rotuloCancelar}
          </Botao>
          <Botao
            variante={perigo ? "perigo" : "primario"}
            carregando={confirmando}
            onClick={onConfirmar}
          >
            {rotuloConfirmar}
          </Botao>
        </div>
      </div>
    </div>,
    document.body,
  );
}
