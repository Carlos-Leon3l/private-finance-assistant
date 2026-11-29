import { useId } from "react";
import { ROTULOS_TEMA, TEMAS, type Tema } from "../../nucleo";
import estilos from "./SeletorTema.module.css";
import { useTema } from "./tema";

const DESCRICOES: Record<Tema, string> = {
  sistema: "Claro ou escuro, como o aparelho estiver.",
  claro: "Papel branco quente, tinta quase preta.",
  escuro: "Grafite quente em camadas. Sem azul, sem brilho.",
  bege: "Creme e sépia, pouca luz azul. Bom à noite.",
};

/** Escolha do tema em botoes de radio, cada um com uma amostra do proprio tema. */
export function SeletorTema() {
  const { tema, efetivo, definirTema } = useTema();
  const nome = useId();
  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.legenda}>Tema</legend>
      {TEMAS.map((t) => (
        <label key={t} className={estilos.opcao}>
          <input
            type="radio"
            name={nome}
            value={t}
            checked={tema === t}
            onChange={() => definirTema(t)}
            className={estilos.radio}
          />
          <span
            className={estilos.amostra}
            data-tema={t === "sistema" ? efetivo : t}
            aria-hidden="true"
          >
            <span className={estilos.amostraTexto}>Aa</span>
            <span className={estilos.amostraEntrada} />
            <span className={estilos.amostraSaida} />
          </span>
          <span className={estilos.textos}>
            <span className={estilos.nome}>{ROTULOS_TEMA[t]}</span>
            <span className={estilos.descricao}>
              {DESCRICOES[t]}
              {t === "sistema" ? ` Agora: ${ROTULOS_TEMA[efetivo].toLowerCase()}.` : ""}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
