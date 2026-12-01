import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ehErroApi } from "../../../nucleo/api/cliente";
import type { Categoria, Transacao } from "../../../nucleo/api/endpoints";
import {
  type FiltrosTela,
  filtrosParaConsulta,
  juntarPaginas,
  mensagemCorrecao,
  mesPadrao,
  plural,
  rotuloMesTitulo,
  temFiltroAlemDoMes,
  textoCorrecao,
} from "../../../nucleo/dominio/transacoes";
import { useAvisos } from "../../app/avisos";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { Icone } from "../../componentes/Icone";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { useCategorias, useCorrigirTransacao, useMeses } from "../../hooks";
import { Filtros } from "./Filtros";
import { FolhaCorrecao } from "./FolhaCorrecao";
import { EsqueletoLista, ListaTransacoes } from "./ListaTransacoes";
import estilos from "./Transacoes.module.css";
import { type OpcoesAlteracao, useFiltrosDaUrl } from "./useFiltrosDaUrl";
import { useListaTransacoes } from "./useListaTransacoes";

const MENSAGEM_ERRO_PADRAO =
  "O assistente não respondeu. Confira se ele está aberto e tente de novo.";

function mensagemDeErro(erro: unknown): string {
  return ehErroApi(erro) ? erro.mensagem : MENSAGEM_ERRO_PADRAO;
}

type Alterar = (mudanca: (atual: FiltrosTela) => FiltrosTela, opcoes?: OpcoesAlteracao) => void;

const soMes = (f: FiltrosTela): FiltrosTela => (f.mes === undefined ? {} : { mes: f.mes });

function useIrPara() {
  const navegar = useNavigate();
  return useCallback(
    (caminho: string) => {
      void navegar(caminho, { viewTransition: transicaoDePaginaDisponivel() });
    },
    [navegar],
  );
}

interface PropsConteudoDoMes {
  readonly mes: string;
  readonly filtros: FiltrosTela;
  readonly nomes: ReadonlyMap<number, string>;
  readonly onAbrir: (t: Transacao) => void;
  readonly alterar: Alterar;
}

/** Lista do mes: so monta quando o mes ja e conhecido (URL ou mes mais recente de /meses). */
const ConteudoDoMes = memo(function ConteudoDoMes({
  mes,
  filtros,
  nomes,
  onAbrir,
  alterar,
}: PropsConteudoDoMes) {
  const consulta = useMemo(() => filtrosParaConsulta(filtros, mes), [filtros, mes]);
  const lista = useListaTransacoes(consulta);
  const irPara = useIrPara();
  const itens = useMemo(() => juntarPaginas(lista.data?.pages ?? []), [lista.data]);
  // Trocou o filtro: a lista anterior fica (esmaecida) ate a nova chegar.
  const atualizando = lista.isPlaceholderData;
  const total = lista.data?.pages.at(-1)?.total ?? 0;
  const nomeMes = rotuloMesTitulo(mes);
  const nomeMesMinusculo = nomeMes.toLowerCase();

  if (lista.isPending || (atualizando && itens.length === 0)) {
    return <EsqueletoLista />;
  }
  if (lista.isError && lista.data === undefined) {
    return (
      <ErroComRetentativa
        mensagem={mensagemDeErro(lista.error)}
        tentando={lista.isFetching}
        onTentarNovamente={() => void lista.refetch()}
      />
    );
  }
  if (itens.length === 0) {
    return temFiltroAlemDoMes(filtros) ? (
      <EstadoVazio
        titulo="Nada neste filtro"
        descricao={`Nenhuma transação de ${nomeMesMinusculo} combina com os filtros escolhidos.`}
        acao={{ rotulo: "Limpar filtros", onClick: () => alterar(soMes) }}
      />
    ) : (
      <EstadoVazio
        titulo={`Nenhuma transação em ${nomeMesMinusculo}`}
        descricao="Escolha outro mês ou importe o extrato deste período."
        acao={{ rotulo: "Importar extrato", onClick: () => irPara("/importar") }}
      />
    );
  }
  const falhouMais = lista.isFetchNextPageError;
  return (
    <section
      className={`${estilos.resultado} ${atualizando ? estilos.atualizando : ""}`}
      aria-label={`Transações de ${nomeMesMinusculo}`}
      aria-busy={atualizando || undefined}
    >
      <p className={estilos.contagem} aria-live="polite">
        {atualizando ? (
          "Atualizando a lista…"
        ) : (
          <>
            {nomeMes} · mostrando {itens.length.toLocaleString("pt-BR")} de{" "}
            {plural(total, "transação", "transações")}
          </>
        )}
      </p>
      <ListaTransacoes itens={itens} nomes={nomes} onAbrir={onAbrir} />
      {falhouMais ? (
        <Aviso tom="erro">
          Não consegui carregar mais. As transações já mostradas continuam aqui; tente de novo.
        </Aviso>
      ) : null}
      {lista.hasNextPage && !atualizando ? (
        <div className={estilos.mais}>
          <Botao
            variante="secundario"
            largo
            carregando={lista.isFetchingNextPage}
            icone={<Icone nome={falhouMais ? "repetir" : "desce"} tamanho={18} />}
            onClick={() => void lista.fetchNextPage()}
          >
            {falhouMais ? "Tentar carregar mais" : "Carregar mais"}
          </Botao>
        </div>
      ) : null}
    </section>
  );
});

function mapaDeNomes(categorias: readonly Categoria[] | undefined): ReadonlyMap<number, string> {
  return new Map((categorias ?? []).map((c) => [c.id, c.nome]));
}

/** RF-04: transacoes do mes, filtros na URL e correcao de categoria numa folha. */
export default function Transacoes() {
  const { filtros, alterar } = useFiltrosDaUrl();
  const meses = useMeses();
  const categorias = useCategorias(true);
  const corrigir = useCorrigirTransacao();
  const { mostrar } = useAvisos();
  const offline = useOffline();
  const irPara = useIrPara();

  const nomes = useMemo(() => mapaDeNomes(categorias.data), [categorias.data]);
  const ativas = useMemo(() => categorias.data?.filter((c) => c.ativa), [categorias.data]);
  const mes = filtros.mes ?? (meses.data === undefined ? undefined : mesPadrao(meses.data));

  // Folha de correcao: a transacao continua guardada durante a animacao de saida.
  const [selecionada, setSelecionada] = useState<Transacao | null>(null);
  const [aberta, setAberta] = useState(false);
  const [abertura, setAbertura] = useState(0);
  const resetar = useRef(corrigir.reset);
  resetar.current = corrigir.reset;
  // Sair da tela ou fechar a folha cancela a correcao em andamento.
  const controle = useRef<AbortController | null>(null);
  useEffect(() => () => controle.current?.abort(), []);

  const onAbrir = useCallback((t: Transacao) => {
    controle.current?.abort();
    controle.current = null;
    resetar.current();
    setSelecionada(t);
    setAbertura((n) => n + 1);
    setAberta(true);
  }, []);
  const fechar = useCallback(() => {
    controle.current?.abort();
    controle.current = null;
    resetar.current();
    setAberta(false);
  }, []);

  const salvar = (categoriaId: number, criarRegra: boolean) => {
    if (selecionada === null || corrigir.isPending) {
      return;
    }
    const atual = new AbortController();
    controle.current = atual;
    corrigir.mutate(
      {
        transacaoId: selecionada.id,
        entrada: { categoria_id: categoriaId, criar_regra: criarRegra },
        signal: atual.signal,
      },
      {
        onSuccess: (resposta) => {
          setAberta(false);
          const m = mensagemCorrecao(resposta);
          mostrar(textoCorrecao(m), m.regraRecusada ? "alerta" : "sucesso");
        },
      },
    );
  };

  const cancelado = ehErroApi(corrigir.error) && corrigir.error.codigo === "cancelado";
  const erroCorrecao =
    corrigir.isError && !cancelado && corrigir.variables?.transacaoId === selecionada?.id
      ? mensagemDeErro(corrigir.error)
      : undefined;

  let conteudo: ReactNode;
  if (mes !== undefined) {
    conteudo = (
      <>
        <Filtros
          filtros={filtros}
          mes={mes}
          meses={meses.data}
          categorias={categorias.data}
          alterar={alterar}
        />
        <ConteudoDoMes
          mes={mes}
          filtros={filtros}
          nomes={nomes}
          onAbrir={onAbrir}
          alterar={alterar}
        />
      </>
    );
  } else if (meses.isPending) {
    conteudo = <EsqueletoLista />;
  } else if (meses.isError) {
    conteudo = (
      <ErroComRetentativa
        mensagem={mensagemDeErro(meses.error)}
        tentando={meses.isFetching}
        onTentarNovamente={() => void meses.refetch()}
      />
    );
  } else {
    conteudo = (
      <EstadoVazio
        titulo="Importe seu primeiro extrato"
        descricao="Depois de importar, as transações aparecem aqui, mês a mês, com a categoria de cada uma."
        acao={{ rotulo: "Importar extrato", onClick: () => irPara("/importar") }}
      />
    );
  }

  return (
    <div className={estilos.pagina}>
      <header className={estilos.cabecalho}>
        <h1>Transações</h1>
        <p className={estilos.resumo}>Toque numa transação para corrigir a categoria.</p>
      </header>
      {conteudo}
      <FolhaCorrecao
        aberta={aberta}
        onFechar={fechar}
        transacao={selecionada}
        abertura={abertura}
        categorias={ativas}
        categoriasComErro={categorias.isError}
        onRecarregarCategorias={() => void categorias.refetch()}
        nomes={nomes}
        enviando={corrigir.isPending}
        erro={erroCorrecao}
        offline={offline}
        onSalvar={salvar}
      />
    </div>
  );
}
