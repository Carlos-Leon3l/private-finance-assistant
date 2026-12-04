import { type FocusEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { type LimitesPeriodo, MAX_DIAS_PERIODO, validarPeriodo } from "../../nucleo";
import { Botao } from "./Botao";
import estilos from "./BotaoCalendario.module.css";

export interface AtalhoPeriodo {
  readonly rotulo: string;
  /** `AAAA-MM-DD` */
  readonly de: string;
  /** `AAAA-MM-DD` */
  readonly ate: string;
}

export interface PropsBotaoCalendario {
  /** Periodo atual (`AAAA-MM-DD`): preenche os campos ao abrir. */
  readonly de: string;
  readonly ate: string;
  /** Primeira e ultima data com extrato: limites dos campos e da validacao. */
  readonly min?: string;
  readonly max?: string;
  /** Padrao: 731 dias (24 meses). */
  readonly maxDias?: number;
  readonly atalhos?: readonly AtalhoPeriodo[];
  /** Chamado so com um periodo valido. O popover fecha e o foco volta ao botao. */
  readonly onAplicar: (de: string, ate: string) => void;
  /** Um periodo livre esta ativo (botao em destaque). */
  readonly ativo?: boolean;
  /** Nome do botao e do popover. */
  readonly rotulo?: string;
}

/**
 * Botao de calendario + popover (nao modal) para escolher um periodo: atalhos e dois
 * `<input type="date">`. Esc fecha e devolve o foco ao botao; clique ou Tab para fora fecha
 * sem roubar o foco. Valida com `validarPeriodo` (fim antes do inicio, min/max, 24 meses) e
 * mostra a mensagem em `role="alert"`, ligada aos campos.
 */
export function BotaoCalendario({
  de,
  ate,
  min,
  max,
  maxDias = MAX_DIAS_PERIODO,
  atalhos = [],
  onAplicar,
  ativo = false,
  rotulo = "Escolher período",
}: PropsBotaoCalendario) {
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const campoDe = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  const [valorDe, setValorDe] = useState(de);
  const [valorAte, setValorAte] = useState(ate);
  const [erro, setErro] = useState("");
  const limites: LimitesPeriodo = {
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
    maxDias,
  };

  const abrir = () => {
    setValorDe(de);
    setValorAte(ate);
    setErro("");
    setAberto(true);
  };
  const fechar = (devolverFoco: boolean) => {
    setAberto(false);
    if (devolverFoco) {
      gatilho.current?.focus();
    }
  };

  useEffect(() => {
    if (aberto) {
      campoDe.current?.focus();
    }
  }, [aberto]);

  useEffect(() => {
    if (!aberto) {
      return undefined;
    }
    const aoClicar = (evento: MouseEvent) => {
      if (evento.target instanceof Node && raiz.current?.contains(evento.target) !== true) {
        setAberto(false);
      }
    };
    document.addEventListener("mousedown", aoClicar);
    return () => document.removeEventListener("mousedown", aoClicar);
  }, [aberto]);

  const aplicar = (novoDe: string, novoAte: string) => {
    const mensagem = validarPeriodo(novoDe, novoAte, limites);
    if (mensagem !== null) {
      setValorDe(novoDe);
      setValorAte(novoAte);
      setErro(mensagem);
      return;
    }
    setAberto(false);
    // Primeiro avisa quem usa (a tela pode trocar de estado); so devolve o foco se o botao
    // ainda estiver na pagina.
    onAplicar(novoDe, novoAte);
    if (gatilho.current?.isConnected === true) {
      gatilho.current.focus();
    }
  };

  const aoTeclar = (evento: KeyboardEvent<HTMLElement>) => {
    if (evento.key === "Escape") {
      evento.stopPropagation();
      fechar(true);
    }
  };

  const aoPerderFoco = (evento: FocusEvent<HTMLElement>) => {
    const destino = evento.relatedTarget;
    if (destino instanceof Node && raiz.current?.contains(destino) !== true) {
      setAberto(false);
    }
  };

  const idErro = `${id}-erro`;
  const invalido = erro === "" ? undefined : true;
  const ligacaoErro = erro === "" ? undefined : idErro;

  return (
    <div className={estilos.raiz} ref={raiz}>
      <button
        ref={gatilho}
        type="button"
        className={`${estilos.gatilho} ${ativo ? estilos.ativo : ""}`}
        aria-label={rotulo}
        title={rotulo}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-controls={aberto ? `${id}-popover` : undefined}
        onKeyDown={aoTeclar}
        onClick={() => (aberto ? fechar(true) : abrir())}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M3 10h18M8 3v4M16 3v4" />
          <rect x="7" y="13" width="3" height="3" rx=".5" fill="currentColor" stroke="none" />
        </svg>
      </button>

      {aberto ? (
        <div
          id={`${id}-popover`}
          className={estilos.popover}
          role="dialog"
          aria-labelledby={`${id}-titulo`}
          onKeyDown={aoTeclar}
          onBlur={aoPerderFoco}
        >
          <h2 id={`${id}-titulo`} className={estilos.titulo}>
            {rotulo}
          </h2>
          {atalhos.length === 0 ? null : (
            // biome-ignore lint/a11y/useSemanticElements: grupo de botoes (nao e um conjunto de campos de formulario).
            <div className={estilos.atalhos} role="group" aria-label="Atalhos de período">
              {atalhos.map((a) => (
                <button
                  key={a.rotulo}
                  type="button"
                  className={estilos.atalho}
                  onClick={() => aplicar(a.de, a.ate)}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>
          )}
          <div className={estilos.datas}>
            <label className={estilos.campo}>
              De
              <input
                ref={campoDe}
                type="date"
                value={valorDe}
                min={min}
                max={max}
                aria-invalid={invalido}
                aria-describedby={ligacaoErro}
                onChange={(e) => setValorDe(e.target.value)}
              />
            </label>
            <label className={estilos.campo}>
              Até
              <input
                type="date"
                value={valorAte}
                min={min}
                max={max}
                aria-invalid={invalido}
                aria-describedby={ligacaoErro}
                onChange={(e) => setValorAte(e.target.value)}
              />
            </label>
          </div>
          <p id={idErro} className={estilos.erro} role="alert">
            {erro}
          </p>
          <div className={estilos.acoes}>
            <Botao variante="secundario" onClick={() => fechar(true)}>
              Cancelar
            </Botao>
            <Botao onClick={() => aplicar(valorDe, valorAte)}>Aplicar</Botao>
          </div>
        </div>
      ) : null}
    </div>
  );
}
