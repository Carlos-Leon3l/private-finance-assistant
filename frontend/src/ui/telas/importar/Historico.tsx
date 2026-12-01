import { type ReactNode, useEffect, useRef, useState } from "react";
import { ehErroApi, type Importacao } from "../../../nucleo";
import {
  descricaoDesfazer,
  formatarInstante,
  maisRecentesPrimeiro,
  quantidade,
  rotuloConta,
} from "../../../nucleo/dominio/importacao";
import { useAvisos } from "../../app/avisos";
import { useOffline } from "../../app/online";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { Dialogo } from "../../componentes/Dialogo";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { useContas, useDesfazerImportacao, useImportacoes } from "../../hooks";
import { mensagemDeErro } from "./erros";
import estilos from "./Importar.module.css";

export interface PropsHistorico {
  /** CTA do estado vazio: abre o seletor de arquivo. */
  readonly onEscolherArquivo: () => void;
}

/**
 * Historico de importacoes com "desfazer". Desfazer pede confirmacao (Dialogo de perigo)
 * e, ao concluir, o hook invalida painel, meses, transacoes, fila e historico.
 */
export function Historico({ onEscolherArquivo }: PropsHistorico) {
  const importacoes = useImportacoes();
  const contas = useContas();
  const desfazer = useDesfazerImportacao();
  const { mostrar } = useAvisos();
  const offline = useOffline();
  // `alvo` fica guardado ao fechar, para o texto nao sumir durante a animacao de saida.
  const [alvo, setAlvo] = useState<Importacao | null>(null);
  const [aberto, setAberto] = useState(false);
  const controle = useRef<AbortController | null>(null);

  // Sair da tela cancela o "desfazer" em andamento.
  useEffect(() => () => controle.current?.abort(), []);

  // Ficou sem rede com o dialogo aberto: fecha e explica (a confirmacao nao chegaria).
  const pendente = desfazer.isPending;
  useEffect(() => {
    if (offline && aberto && !pendente) {
      setAberto(false);
      mostrar("Sem conexão: nada foi desfeito. Tente de novo quando a rede voltar.", "alerta");
    }
  }, [offline, aberto, pendente, mostrar]);

  const nomeConta = (id: number) => rotuloConta(contas.data?.find((c) => c.id === id));

  function confirmar() {
    if (alvo === null || !aberto || offline || desfazer.isPending) {
      return;
    }
    const atual = new AbortController();
    controle.current = atual;
    desfazer.mutate(
      { importacaoId: alvo.id, signal: atual.signal },
      {
        onSuccess: () => {
          setAberto(false);
          mostrar("Importação desfeita. Painel e transações já foram atualizados.");
        },
        onError: (erro) => {
          setAberto(false);
          if (ehErroApi(erro) && erro.codigo === "cancelado") {
            return;
          }
          mostrar(
            ehErroApi(erro)
              ? `Não deu para desfazer: ${erro.mensagem}`
              : "Não deu para desfazer. Tente de novo.",
            "erro",
          );
        },
      },
    );
  }

  let conteudo: ReactNode;
  if (importacoes.isPending) {
    conteudo = (
      <div aria-busy="true">
        <span className="visualmente-oculto">Carregando importações</span>
        {[0, 1, 2].map((i) => (
          <div key={i} className={estilos.linhaSkeleton}>
            <div className={estilos.pilhaSkeleton}>
              <Skeleton largura="55%" altura="1rem" />
              <Skeleton largura="75%" altura="0.875rem" />
            </div>
            <Skeleton largura="6rem" altura="2.75rem" forma="bloco" />
          </div>
        ))}
      </div>
    );
  } else if (importacoes.isError) {
    conteudo = (
      <ErroComRetentativa
        nivel={3}
        mensagem={mensagemDeErro(importacoes.error)}
        tentando={importacoes.isFetching}
        onTentarNovamente={() => void importacoes.refetch()}
      />
    );
  } else if (importacoes.data.length === 0) {
    conteudo = (
      <EstadoVazio
        nivel={3}
        titulo="Nenhuma importação ainda"
        descricao="Os extratos que você enviar aparecem aqui, com a opção de desfazer."
        acao={{ rotulo: "Escolher arquivo", onClick: onEscolherArquivo }}
      />
    );
  } else {
    conteudo = (
      <ul className={estilos.lista}>
        {maisRecentesPrimeiro(importacoes.data).map((imp) => {
          const quando = formatarInstante(imp.criada_em);
          const conta = nomeConta(imp.conta_id);
          return (
            <li key={imp.id} className={estilos.item}>
              <div className={estilos.itemTexto}>
                <p className={estilos.itemTitulo}>
                  <span>{conta}</span>
                  <Selo tom="neutro" icone={null}>
                    {imp.formato.toUpperCase()}
                  </Selo>
                </p>
                <p className={estilos.meta}>
                  <span className="numero">{quando}</span> ·{" "}
                  {quantidade(imp.novas, "nova", "novas")} ·{" "}
                  {quantidade(imp.duplicadas, "duplicada", "duplicadas")}
                </p>
              </div>
              <Botao
                variante="secundario"
                disabled={offline}
                aria-label={`Desfazer importação nº ${imp.id}, ${conta}, de ${quando}`}
                onClick={() => {
                  setAlvo(imp);
                  setAberto(true);
                }}
              >
                Desfazer
              </Botao>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Cartao titulo="Importações anteriores">
      {conteudo}
      <Dialogo
        aberto={aberto}
        perigo
        titulo="Desfazer esta importação?"
        descricao={alvo === null ? "" : descricaoDesfazer(alvo)}
        rotuloConfirmar="Desfazer importação"
        confirmando={desfazer.isPending}
        onConfirmar={confirmar}
        onCancelar={() => setAberto(false)}
      />
    </Cartao>
  );
}
