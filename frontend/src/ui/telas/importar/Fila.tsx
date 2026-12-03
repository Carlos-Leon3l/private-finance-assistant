import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { AVISO_IA_OFFLINE, progressoFila, quantidade } from "../../../nucleo/dominio/importacao";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Icone } from "../../componentes/Icone";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { Skeleton } from "../../componentes/Skeleton";
import { useReprocessar, useSaude, useTarefas } from "../../hooks";
import { mensagemDeErro } from "./erros";
import estilos from "./Importar.module.css";

/** Estados da API (contrato de URL com Transacoes). */
const LINK_REVISAR = "/transacoes?estado=pendente_revisao";
const LINK_SEM_CATEGORIA = "/transacoes?estado=sem_categoria";

export interface PropsFila {
  /** `enfileiradas` da importacao feita nesta visita (base da porcentagem). */
  readonly enfileiradas?: number | undefined;
  /** Inicio do envio: a fila so conta como "concluida" com leitura posterior a ele. */
  readonly enviadoEm?: number | undefined;
}

interface RetomadaLocal {
  readonly enfileiradas: number;
  readonly enviadoEm: number;
}

/**
 * Progresso da classificacao. `useTarefas` repete a cada 3 s SO enquanto houver tarefa
 * pendente/processando e para ao sair da tela; quando a fila esvazia, o evento
 * `fila_concluida` atualiza painel e transacoes. IA offline e aviso, nao erro.
 */
export function Fila({ enfileiradas, enviadoEm }: PropsFila) {
  const tarefas = useTarefas();
  const saude = useSaude();
  const reprocessar = useReprocessar();
  const offline = useOffline();
  const transicao = transicaoDePaginaDisponivel();
  const iaOffline = saude.data?.ia === "offline";
  const controleAbortar = useRef<AbortController | null>(null);
  const [retomada, setRetomada] = useState<RetomadaLocal | null>(null);
  const [semItensEm, setSemItensEm] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      controleAbortar.current?.abort();
    };
  }, []);

  // Novo envio externo na visita substitui referencia anterior de retomada.
  const usaRetomada =
    retomada !== null && (enviadoEm === undefined || retomada.enviadoEm > enviadoEm);
  const baseEnfileiradas = usaRetomada ? retomada.enfileiradas : enfileiradas;
  const baseEnviadoEm = usaRetomada ? retomada.enviadoEm : enviadoEm;
  const semItensParaRetomar =
    semItensEm !== null && (enviadoEm === undefined || semItensEm > enviadoEm);

  const tentarNovamente = () => {
    controleAbortar.current?.abort();
    const ctrl = new AbortController();
    controleAbortar.current = ctrl;
    setSemItensEm(null);
    const inicio = Date.now();
    reprocessar.mutate(
      { signal: ctrl.signal },
      {
        onSuccess: (resposta) => {
          if (resposta.enfileiradas > 0) {
            setRetomada({ enfileiradas: resposta.enfileiradas, enviadoEm: inicio });
          } else {
            setSemItensEm(inicio);
          }
        },
      },
    );
  };

  if (tarefas.isPending) {
    return (
      <Cartao titulo="Classificação">
        <div className={estilos.fila} aria-busy="true">
          <span className="visualmente-oculto">Carregando a fila de classificação</span>
          <Skeleton largura="60%" altura="1.25rem" />
          <Skeleton largura="100%" altura="0.75rem" forma="bloco" />
        </div>
      </Cartao>
    );
  }

  if (tarefas.isError) {
    return (
      <Cartao titulo="Classificação">
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui ver a fila"
          mensagem={mensagemDeErro(tarefas.error)}
          tentando={tarefas.isFetching}
          onTentarNovamente={() => void tarefas.refetch()}
        />
      </Cartao>
    );
  }

  const p = progressoFila(tarefas.data, baseEnfileiradas);
  // Cache antigo (de antes do envio) sem tarefas ativas NAO significa que a fila deste envio
  // terminou: so vale uma leitura de /tarefas feita depois do envio comecar.
  const leituraPosEnvio = baseEnviadoEm !== undefined && tarefas.dataUpdatedAt > baseEnviadoEm;
  const esperaFila = !p.ativa && baseEnfileiradas !== undefined && baseEnfileiradas > 0;
  const terminouAgora = esperaFila && leituraPosEnvio;
  const conferindo = esperaFila && !leituraPosEnvio;

  return (
    <Cartao titulo="Classificação">
      <div className={estilos.fila}>
        {/* Regiao viva so com o estado geral (o numero muda a cada 3 s e nao e anunciado). */}
        <p role="status" className={estilos.estadoFila}>
          {p.ativa ? (
            <>
              <Icone nome="ia" tamanho={20} />
              {iaOffline ? "Classificação pausada" : "Classificando…"}
            </>
          ) : conferindo ? (
            <>
              <Icone nome="ia" tamanho={20} />
              Conferindo a fila…
            </>
          ) : terminouAgora ? (
            <>
              <Icone nome="check" tamanho={20} />
              Classificação concluída
            </>
          ) : (
            <>
              <Icone nome="check" tamanho={20} />
              Nada esperando a IA
            </>
          )}
        </p>

        {p.ativa ? (
          <>
            <progress
              className={estilos.barra}
              max={100}
              {...(p.porcentagem === null ? {} : { value: p.porcentagem })}
              aria-label="Progresso da classificação"
            />
            <p className={estilos.nota}>
              Faltam{" "}
              <strong className={estilos.numeroFila}>
                {quantidade(p.aguardando, "transação", "transações")}
              </strong>
              {p.porcentagem === null ? "" : ` · ${p.porcentagem}% pronto`}. A página atualiza
              sozinha.
            </p>
          </>
        ) : null}

        {iaOffline ? <Aviso tom="alerta">{AVISO_IA_OFFLINE}</Aviso> : null}

        {p.lotesComFalha > 0 ? (
          <Aviso tom="alerta">
            {quantidade(
              p.lotesComFalha,
              "lote não foi classificado",
              "lotes não foram classificados",
            )}
            : tente classificar novamente com a IA ou abra as transações sem categoria.
          </Aviso>
        ) : null}

        {reprocessar.isError ? <Aviso tom="erro">{mensagemDeErro(reprocessar.error)}</Aviso> : null}

        {semItensParaRetomar &&
        !p.ativa &&
        !conferindo &&
        !terminouAgora &&
        p.lotesComFalha === 0 ? (
          <p role="status" className={estilos.nota}>
            Nenhuma transação sem categoria ficou pendente.
          </p>
        ) : null}

        {p.lotesComFalha > 0 || terminouAgora ? (
          <div className={estilos.acoes}>
            {!p.ativa && p.lotesComFalha > 0 ? (
              <Botao
                variante="secundario"
                carregando={reprocessar.isPending}
                disabled={offline}
                icone={<Icone nome="ia" tamanho={18} />}
                onClick={tentarNovamente}
              >
                {reprocessar.isPending ? "Reenviando à fila…" : "Classificar novamente"}
              </Botao>
            ) : null}

            {p.lotesComFalha > 0 ? (
              <Link to={LINK_SEM_CATEGORIA} viewTransition={transicao} className={estilos.link}>
                Ver sem categoria
              </Link>
            ) : null}

            {terminouAgora ? (
              <Link to={LINK_REVISAR} viewTransition={transicao} className={estilos.link}>
                Revisar pendentes
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    </Cartao>
  );
}
