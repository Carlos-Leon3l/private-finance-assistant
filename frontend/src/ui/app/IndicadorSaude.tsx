import { Icone, type NomeIcone } from "../componentes/Icone";
import estilos from "./IndicadorSaude.module.css";

/**
 * Indicador provisorio de saude no cabecalho (RF-02). So desenha: quem liga ao
 * GET /saude (a cada 30 s e ao focar a aba) e a tarefa #13.
 */
export interface PropsIndicadorSaude {
  readonly ia: "pronta" | "offline" | "desconhecida";
  /** Extratos/transacoes aguardando classificacao. */
  readonly pendentes: number;
  readonly estado: "carregando" | "ok" | "erro";
}

function resumo({ ia, pendentes, estado }: PropsIndicadorSaude): {
  texto: string;
  icone: NomeIcone;
  tom: "neutro" | "ok" | "alerta" | "erro";
} {
  if (estado === "carregando") {
    return { texto: "Verificando…", icone: "ia", tom: "neutro" };
  }
  if (estado === "erro") {
    return { texto: "Assistente fora do ar", icone: "alerta", tom: "erro" };
  }
  const fila = pendentes > 0 ? ` · ${pendentes} na fila` : "";
  if (ia === "offline") {
    return { texto: `IA offline${fila}`, icone: "offline", tom: "alerta" };
  }
  if (ia === "desconhecida") {
    return { texto: `IA sem resposta${fila}`, icone: "ia", tom: "neutro" };
  }
  return { texto: `IA pronta${fila}`, icone: "check", tom: "ok" };
}

export function IndicadorSaude(props: PropsIndicadorSaude) {
  const { texto, icone, tom } = resumo(props);
  return (
    <p className={`${estilos.indicador} ${estilos[tom]}`} role="status">
      <Icone nome={icone} tamanho={16} />
      <span className="visualmente-oculto">Estado do assistente: </span>
      <span className={estilos.texto}>{texto}</span>
    </p>
  );
}
