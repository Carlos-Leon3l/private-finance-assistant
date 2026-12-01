import { type SelectHTMLAttributes, useId } from "react";
import type { Categoria } from "../../../nucleo";
import {
  type DestinosExclusao,
  ROTULOS_TIPO_SINGULAR,
  rotuloDestino,
} from "../../../nucleo/dominio/categorias";
// Mesmo visual do `Seletor` compartilhado (so leitura do CSS dele); este precisa de <optgroup>.
import estilosCampo from "../../componentes/Campo.module.css";
import { Icone } from "../../componentes/Icone";

export interface PropsSeletorDestino
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "children"> {
  readonly rotulo: string;
  readonly origem: Pick<Categoria, "tipo">;
  readonly destinos: DestinosExclusao;
  readonly dica?: string | undefined;
  readonly erro?: string | undefined;
}

/**
 * Seletor do destino de `mover_para` em dois grupos: as do mesmo tipo da origem e,
 * separadas, as de outros tipos (com o tipo no rotulo).
 */
export function SeletorDestino({
  rotulo,
  origem,
  destinos,
  dica,
  erro,
  ...resto
}: PropsSeletorDestino) {
  const id = useId();
  const idDica = `${id}-dica`;
  const idErro = `${id}-erro`;
  const descritoPor =
    [dica === undefined ? "" : idDica, erro === undefined ? "" : idErro]
      .filter(Boolean)
      .join(" ") || undefined;
  const tipoOrigem = ROTULOS_TIPO_SINGULAR[origem.tipo];
  return (
    <div className={estilosCampo.campo}>
      <label htmlFor={id} className={estilosCampo.rotulo}>
        {rotulo}
      </label>
      <div className={estilosCampo.envoltorioSeletor}>
        <select
          {...resto}
          id={id}
          className={`${estilosCampo.controle} ${estilosCampo.seletor}`}
          aria-invalid={erro === undefined ? undefined : true}
          aria-describedby={descritoPor}
        >
          <option value="">Escolha uma categoria</option>
          {destinos.mesmoTipo.length === 0 ? null : (
            <optgroup label={`Mesmo tipo (${tipoOrigem})`}>
              {destinos.mesmoTipo.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {rotuloDestino(c, false)}
                </option>
              ))}
            </optgroup>
          )}
          {destinos.outrosTipos.length === 0 ? null : (
            <optgroup label="Outros tipos">
              {destinos.outrosTipos.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {rotuloDestino(c, true)}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <Icone nome="desce" tamanho={16} className={estilosCampo.seta} />
      </div>
      {dica === undefined ? null : (
        <p id={idDica} className={estilosCampo.dica}>
          {dica}
        </p>
      )}
      {erro === undefined ? null : (
        <p id={idErro} className={estilosCampo.erro}>
          <Icone nome="alerta" tamanho={16} />
          {erro}
        </p>
      )}
    </div>
  );
}
