/**
 * Cartao "Primeiros passos" (RF-06): tres passos marcados a partir do estado REAL do app
 * (extrato importado? transacoes sem categoria no mes mais recente? alguma meta?). Some sozinho
 * quando os tres estao feitos ou ao "Dispensar" (preferencia `assistente.boas-vindas`). Enquanto
 * as consultas carregam ou se alguma falhar, nao aparece: nunca mostra passo errado.
 */
import { useState } from "react";
import { Link } from "react-router";
import type { Mes } from "../../../nucleo";
import {
  type ArmazenamentoLocal,
  boasVindasDispensadas,
  dispensarBoasVindas,
  obterArmazenamento,
} from "../../../nucleo";
import { caminhoTransacoesDoPainel, periodoDoMesInteiro } from "../../../nucleo/dominio/periodo";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { Icone } from "../../componentes/Icone";
import { useOrcamentos, useResumo } from "../../hooks";
import estilos from "./Painel.module.css";

interface Passo {
  readonly chave: string;
  readonly texto: string;
  readonly feito: boolean;
  readonly acao: { readonly rotulo: string; readonly para: string } | null;
}

function armazenamentoPadrao(): ArmazenamentoLocal | null {
  return obterArmazenamento(() => window.localStorage);
}

export function BlocoPrimeirosPassos({
  lista,
  transicao,
}: {
  /** Meses importados, do mais recente para o mais antigo (nao vazia: passo 1 feito). */
  readonly lista: readonly Mes[];
  readonly transicao: boolean;
}) {
  const [dispensado, setDispensado] = useState(() => boasVindasDispensadas(armazenamentoPadrao()));
  const recente = lista[0]?.mes;
  const resumo = useResumo(dispensado ? undefined : recente);
  const orcamentos = useOrcamentos();

  if (
    dispensado ||
    recente === undefined ||
    resumo.data === undefined ||
    orcamentos.data === undefined
  ) {
    return null;
  }
  const pendentes = resumo.data.sem_categoria?.quantidade ?? 0;
  const passos: Passo[] = [
    { chave: "importar", texto: "Importar o primeiro extrato", feito: true, acao: null },
    {
      chave: "revisar",
      texto:
        pendentes === 0
          ? "Revisar as transações sem categoria"
          : `Revisar as ${pendentes} transações sem categoria`,
      feito: pendentes === 0,
      acao: {
        rotulo: "Revisar",
        para: caminhoTransacoesDoPainel(
          periodoDoMesInteiro(recente),
          { categoria: null, foco: null },
          { estado: "pendente_revisao" },
        ),
      },
    },
    {
      chave: "meta",
      texto: "Criar a primeira meta",
      feito: orcamentos.data.length > 0,
      acao: { rotulo: "Criar meta", para: "/categorias" },
    },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  if (feitos === passos.length) {
    return null;
  }

  return (
    <Cartao
      titulo="Primeiros passos"
      className={estilos.passos}
      extra={
        <Botao
          variante="fantasma"
          onClick={() => {
            dispensarBoasVindas(armazenamentoPadrao());
            setDispensado(true);
          }}
        >
          Dispensar
        </Botao>
      }
    >
      <p className={estilos.subtitulo}>{`${feitos} de ${passos.length} passos concluídos`}</p>
      <ol className={estilos.listaPassos}>
        {passos.map((p) => (
          <li key={p.chave} className={p.feito ? estilos.passoFeito : estilos.passoPendente}>
            <span className={estilos.marcaPasso} aria-hidden="true">
              {p.feito ? <Icone nome="check" tamanho={14} /> : null}
            </span>
            <span>
              {p.texto}
              <span className="visualmente-oculto">{p.feito ? " (feito)" : " (pendente)"}</span>
            </span>
            {p.feito || p.acao === null ? null : (
              <Link className={estilos.atalho} to={p.acao.para} viewTransition={transicao}>
                {p.acao.rotulo}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </Cartao>
  );
}
