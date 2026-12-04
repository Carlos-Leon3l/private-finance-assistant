import type { ReactNode } from "react";
import { NavLink } from "react-router";
import { Icone } from "../componentes/Icone";
import { transicaoDePaginaDisponivel } from "../componentes/presenca";
import { useImportacoes, useMeses } from "../hooks";
import type { PropsIndicadorSaude } from "./IndicadorSaude";
import estilos from "./SituacaoLateral.module.css";
import { dataDoUltimoExtrato, intervaloMeses, mesCurto } from "./situacao";

type Tom = "neutro" | "ok" | "alerta" | "erro";

interface Consulta {
  readonly isPending: boolean;
  readonly isError: boolean;
}

/** Texto enquanto a consulta nao tem dados (carregando ou falha); `undefined` = ha dados. */
function enquanto(consulta: Consulta, offline: boolean): string | undefined {
  if (consulta.isError) {
    return offline ? "sem conexão" : "indisponível";
  }
  if (consulta.isPending) {
    return "…";
  }
  return undefined;
}

function estadoIa(saude: PropsIndicadorSaude): { texto: string; tom: Tom } {
  if (saude.estado === "carregando") {
    return { texto: "verificando…", tom: "neutro" };
  }
  if (saude.estado === "erro") {
    return { texto: "fora do ar", tom: "erro" };
  }
  if (saude.ia === "pronta") {
    return { texto: "pronta", tom: "ok" };
  }
  if (saude.ia === "offline") {
    return { texto: "offline", tom: "alerta" };
  }
  return { texto: "sem resposta", tom: "neutro" };
}

function textoFila(saude: PropsIndicadorSaude): string {
  if (saude.estado === "carregando") {
    return "…";
  }
  if (saude.estado === "erro") {
    return "—";
  }
  return saude.pendentes > 0 ? `${saude.pendentes} na fila` : "vazia";
}

function Linha({ rotulo, children }: { readonly rotulo: string; readonly children: ReactNode }) {
  return (
    <div className={estilos.linha}>
      <span className={estilos.rotuloLinha}>{rotulo}</span>
      <span className={estilos.valor}>{children}</span>
    </div>
  );
}

/**
 * Bloco "Situacao" no rodape da barra lateral (PC). Recolhida, vira so um ponto de status
 * com o resumo em `aria-label` e `title`. Fontes: /saude (via props), /importacoes e /meses.
 */
export function SituacaoLateral({
  saude,
  recolhido,
  offline,
}: {
  readonly saude: PropsIndicadorSaude;
  readonly recolhido: boolean;
  readonly offline: boolean;
}) {
  const importacoes = useImportacoes();
  const meses = useMeses();
  const ia = estadoIa(saude);
  const fila = textoFila(saude);

  if (recolhido) {
    const resumo = `Situação: IA local ${ia.texto}, fila ${fila}`;
    return (
      <span
        role="img"
        aria-label={resumo}
        title={resumo}
        className={`${estilos.ponto} ${estilos.mini} ${estilos[ia.tom]}`}
      />
    );
  }

  const extrato =
    enquanto(importacoes, offline) ?? dataDoUltimoExtrato(importacoes.data) ?? "nenhum";
  const intervalo = intervaloMeses(meses.data);
  const historico =
    enquanto(meses, offline) ??
    (intervalo === undefined
      ? "sem lançamentos"
      : intervalo.primeiro === intervalo.ultimo
        ? mesCurto(intervalo.ultimo)
        : `${mesCurto(intervalo.primeiro)} – ${mesCurto(intervalo.ultimo)}`);

  return (
    <section className={estilos.bloco} aria-label="Situação do sistema">
      <h2 className={estilos.titulo}>Situação</h2>
      <Linha rotulo="IA local">
        <span className={`${estilos.ponto} ${estilos[ia.tom]}`} aria-hidden="true" />
        {ia.texto}
      </Linha>
      <Linha rotulo="Fila da IA">{fila}</Linha>
      <Linha rotulo="Último extrato">{extrato}</Linha>
      <Linha rotulo="Histórico">{historico}</Linha>
      <NavLink
        to="/importar"
        viewTransition={transicaoDePaginaDisponivel()}
        className={`${estilos.importar}`}
      >
        <Icone nome="importar" tamanho={16} />
        <span>Importar extrato</span>
      </NavLink>
    </section>
  );
}
