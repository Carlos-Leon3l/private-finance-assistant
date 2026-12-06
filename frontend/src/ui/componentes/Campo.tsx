import { type InputHTMLAttributes, type SelectHTMLAttributes, useId, useState } from "react";
import estilos from "./Campo.module.css";
import { Icone } from "./Icone";

interface Comum {
  readonly rotulo: string;
  /** Ajuda curta sob o campo. */
  readonly dica?: string | undefined;
  /** Mensagem de erro (diz como resolver). Liga aria-invalid. */
  readonly erro?: string | undefined;
}

function Ajudas({ idDica, idErro, dica, erro }: Comum & { idDica: string; idErro: string }) {
  return (
    <>
      {dica === undefined ? null : (
        <p id={idDica} className={estilos.dica}>
          {dica}
        </p>
      )}
      {erro === undefined ? null : (
        <p id={idErro} className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} />
          {erro}
        </p>
      )}
    </>
  );
}

function descritoPor(idDica: string, idErro: string, { dica, erro }: Comum): string | undefined {
  const ids = [dica === undefined ? "" : idDica, erro === undefined ? "" : idErro].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

export interface PropsCampo extends Comum, Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {}

export function Campo({ rotulo, dica, erro, className, ...resto }: PropsCampo) {
  const id = useId();
  const idDica = `${id}-dica`;
  const idErro = `${id}-erro`;
  return (
    <div className={`${estilos.campo} ${className ?? ""}`}>
      <label htmlFor={id} className={estilos.rotulo}>
        {rotulo}
      </label>
      <input
        {...resto}
        id={id}
        className={estilos.controle}
        aria-invalid={erro === undefined ? undefined : true}
        aria-describedby={descritoPor(idDica, idErro, { rotulo, dica, erro })}
      />
      <Ajudas idDica={idDica} idErro={idErro} rotulo={rotulo} dica={dica} erro={erro} />
    </div>
  );
}

export interface PropsCampoSenha
  extends Comum,
    Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type" | "autoComplete"> {
  /** `current-password` (entrar, senha atual) ou `new-password` (senha nova). */
  readonly autoComplete: "current-password" | "new-password";
}

/**
 * Campo de senha com botao "Mostrar" (aria-pressed). O valor so vive no estado do
 * formulario: nunca e guardado no navegador. Sem corretor nem maiusculas automaticas.
 */
export function CampoSenha({ rotulo, dica, erro, className, ...resto }: PropsCampoSenha) {
  const id = useId();
  const idDica = `${id}-dica`;
  const idErro = `${id}-erro`;
  const [visivel, setVisivel] = useState(false);
  return (
    <div className={`${estilos.campo} ${className ?? ""}`}>
      <label htmlFor={id} className={estilos.rotulo}>
        {rotulo}
      </label>
      <div className={estilos.envoltorioSenha}>
        <input
          {...resto}
          id={id}
          type={visivel ? "text" : "password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={`${estilos.controle} ${estilos.senha}`}
          aria-invalid={erro === undefined ? undefined : true}
          aria-describedby={descritoPor(idDica, idErro, { rotulo, dica, erro })}
        />
        <button
          type="button"
          className={estilos.mostrar}
          // Nome fixo (contem o texto visivel); o estado vem so de aria-pressed.
          aria-label="Mostrar senha"
          aria-pressed={visivel}
          aria-controls={id}
          onClick={() => setVisivel((v) => !v)}
        >
          Mostrar
        </button>
      </div>
      <Ajudas idDica={idDica} idErro={idErro} rotulo={rotulo} dica={dica} erro={erro} />
    </div>
  );
}

export interface OpcaoSeletor {
  readonly valor: string;
  readonly rotulo: string;
}

export interface PropsSeletor extends Comum, Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  readonly opcoes: readonly OpcaoSeletor[];
  /** Rotulo so para leitores de tela (ex.: seletor compacto no cabecalho). */
  readonly rotuloOculto?: boolean;
}

export function Seletor({
  rotulo,
  dica,
  erro,
  opcoes,
  rotuloOculto = false,
  className,
  ...resto
}: PropsSeletor) {
  const id = useId();
  const idDica = `${id}-dica`;
  const idErro = `${id}-erro`;
  return (
    <div className={`${estilos.campo} ${className ?? ""}`}>
      <label htmlFor={id} className={rotuloOculto ? "visualmente-oculto" : estilos.rotulo}>
        {rotulo}
      </label>
      <div className={estilos.envoltorioSeletor}>
        <select
          {...resto}
          id={id}
          className={`${estilos.controle} ${estilos.seletor}`}
          aria-invalid={erro === undefined ? undefined : true}
          aria-describedby={descritoPor(idDica, idErro, { rotulo, dica, erro })}
        >
          {opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
        <Icone nome="desce" tamanho={16} className={estilos.seta} />
      </div>
      <Ajudas idDica={idDica} idErro={idErro} rotulo={rotulo} dica={dica} erro={erro} />
    </div>
  );
}
