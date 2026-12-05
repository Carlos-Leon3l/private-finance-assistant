/**
 * Tela Mercado (RF-07). Indicadores, ativos (variacoes e sparkline), resumo do dia, grafico em
 * base 100 com o CDI de referencia e manchetes. TODOS os numeros vem prontos da API (`e4`);
 * o nucleo so formata. Filtros na URL: `?periodo=1m|6m|1a|5a` e `?ativo=TICKER` (destaque).
 */
import { useState } from "react";
import { useSearchParams } from "react-router";
import type { Mercado as DadosMercado } from "../../../nucleo/api/endpoints";
import {
  ehPeriodoMercado,
  formatarInstante,
  type PeriodoMercado,
  ROTULOS_PERIODO,
} from "../../../nucleo/mercado";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { ChipsFiltro } from "../../componentes/ChipsFiltro";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { Icone } from "../../componentes/Icone";
import { Skeleton } from "../../componentes/Skeleton";
import { useMercado } from "../../hooks";
import estilosPainel from "../painel/Painel.module.css";
import { mensagemDeErro } from "./apoio";
import { BlocoAtivos } from "./BlocoAtivos";
import { BlocoGrafico } from "./BlocoGrafico";
import { BlocoIndicadores } from "./BlocoIndicadores";
import { BlocoManchetes } from "./BlocoManchetes";
import { BlocoResumoDia } from "./BlocoResumoDia";
import { type EstadoColeta, useColeta } from "./coleta";
import { FolhaEditarLista } from "./FolhaEditarLista";
import estilos from "./Mercado.module.css";

const PERIODO_PADRAO: PeriodoMercado = "1a";

function Cabecalho({ coleta, extra }: { coleta?: string | undefined; extra?: React.ReactNode }) {
  return (
    <header className={estilosPainel.cabecalho}>
      <div className={estilosPainel.titulos}>
        <h1>Mercado</h1>
        {coleta === undefined ? null : <p className={estilos.coleta}>{coleta}</p>}
      </div>
      {extra}
    </header>
  );
}

function Carregando() {
  return (
    <div className={estilosPainel.pagina} aria-busy="true">
      <Cabecalho />
      <p className="visualmente-oculto" role="status">
        Carregando o mercado
      </p>
      <div className={estilosPainel.metricas} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={estilosPainel.esqueletoCartao}>
            <Skeleton largura="40%" altura="1rem" />
            <Skeleton largura="70%" altura="2rem" />
          </div>
        ))}
      </div>
      <div className={estilosPainel.grade} aria-hidden="true">
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
      </div>
    </div>
  );
}

/** Texto do andamento (regiao viva) e avisos da coleta. */
function AndamentoColeta({ coleta, offline }: { coleta: EstadoColeta; offline: boolean }) {
  let texto = "";
  if (coleta.enviando) {
    texto = "Pedindo a atualização…";
  } else if (coleta.fase === "pendente") {
    texto = "Atualização na fila: aguardando o processador de tarefas.";
  } else if (coleta.fase === "processando") {
    texto = "Coletando cotações, indicadores e manchetes…";
  } else if (coleta.concluiu) {
    texto = "Mercado atualizado.";
  }
  return (
    <>
      <p role="status" className={estilos.coleta}>
        {texto}
      </p>
      {coleta.assistenteForaDoAr ? (
        <Aviso tom="erro" anunciar={false}>
          O assistente está fora do ar: a coleta não acontece até ele voltar.
        </Aviso>
      ) : coleta.workerParado ? (
        <Aviso tom="alerta" anunciar={false}>
          A atualização está na fila, mas o processador de tarefas (worker) parece parado. Confira
          se ele está rodando; a coleta começa assim que ele voltar.
        </Aviso>
      ) : null}
      {coleta.falhou ? (
        <Aviso tom="alerta" anunciar={false}>
          A última coleta falhou. Os dados mostrados são os da coleta anterior; tente de novo mais
          tarde.
        </Aviso>
      ) : null}
      {coleta.erroPedido === null || coleta.erroPedido === undefined ? null : (
        <Aviso tom="erro" anunciar={false}>
          {mensagemDeErro(coleta.erroPedido, offline)}
        </Aviso>
      )}
    </>
  );
}

function BotaoAtualizar({ coleta, offline }: { coleta: EstadoColeta; offline: boolean }) {
  return (
    <Botao
      variante="primario"
      carregando={coleta.coletando}
      disabled={offline}
      icone={<Icone nome="repetir" tamanho={18} />}
      onClick={coleta.pedir}
    >
      {coleta.coletando ? "Atualizando…" : "Atualizar agora"}
    </Botao>
  );
}

export default function Mercado() {
  const mercado = useMercado();
  const offline = useOffline();
  const coleta = useColeta();
  const [editando, setEditando] = useState(false);

  const acoes = (
    <div className={estilos.acoesCabecalho}>
      <Botao
        variante="secundario"
        icone={<Icone nome="editar" tamanho={18} />}
        onClick={() => setEditando(true)}
      >
        Editar lista
      </Botao>
      <BotaoAtualizar coleta={coleta} offline={offline} />
    </div>
  );
  const folha = <FolhaEditarLista aberta={editando} onFechar={() => setEditando(false)} />;

  if (mercado.isPending) {
    return <Carregando />;
  }

  if (mercado.isError) {
    return (
      <div className={estilosPainel.pagina}>
        <Cabecalho extra={acoes} />
        <ErroComRetentativa
          titulo="Não consegui carregar o mercado"
          mensagem={mensagemDeErro(mercado.error, offline)}
          tentando={mercado.isFetching}
          onTentarNovamente={() => void mercado.refetch()}
        />
        {folha}
      </div>
    );
  }

  const dados = mercado.data;
  if (dados.ultima_coleta === null) {
    return (
      <div className={estilosPainel.pagina}>
        <Cabecalho extra={acoes} />
        <AndamentoColeta coleta={coleta} offline={offline} />
        <EstadoVazio
          titulo="Nenhuma coleta ainda"
          descricao="A coleta busca indicadores do Banco Central, cotações dos ativos da lista e as manchetes das fontes cadastradas. Ela roda sozinha nos dias úteis; para começar agora, use Atualizar agora."
        />
        {folha}
      </div>
    );
  }

  return (
    <MercadoPopulado
      dados={dados}
      acoes={acoes}
      folha={folha}
      coleta={coleta}
      offline={offline}
      editar={() => setEditando(true)}
    />
  );
}

function MercadoPopulado({
  dados,
  acoes,
  folha,
  coleta,
  offline,
  editar,
}: {
  readonly dados: DadosMercado;
  readonly acoes: React.ReactNode;
  readonly folha: React.ReactNode;
  readonly coleta: EstadoColeta;
  readonly offline: boolean;
  readonly editar: () => void;
}) {
  const [parametros, setParametros] = useSearchParams();
  const [anuncio, setAnuncio] = useState("");
  const pedido = parametros.get("periodo");
  const periodo = ehPeriodoMercado(pedido) ? pedido : PERIODO_PADRAO;
  const pedidoAtivo = parametros.get("ativo");
  const ativoSel = dados.ativos.find((a) => a.codigo === pedidoAtivo) ?? null;

  const navegar = (p: PeriodoMercado, ativo: string | null) => {
    const novo = new URLSearchParams();
    if (p !== PERIODO_PADRAO) {
      novo.set("periodo", p);
    }
    if (ativo !== null) {
      novo.set("ativo", ativo);
    }
    setParametros(novo, { preventScrollReset: true });
  };
  const alternarAtivo = (codigo: string) => {
    const novo = ativoSel?.codigo === codigo ? null : codigo;
    navegar(periodo, novo);
    const nome = dados.ativos.find((a) => a.codigo === codigo)?.nome ?? codigo;
    setAnuncio(novo === null ? "Destaque removido" : `Destacando ${nome} no gráfico`);
  };

  return (
    <div className={estilosPainel.pagina}>
      <Cabecalho coleta={`Última coleta: ${formatarInstante(dados.ultima_coleta)}`} extra={acoes} />
      <AndamentoColeta coleta={coleta} offline={offline} />

      <BlocoIndicadores indicadores={dados.indicadores} />

      <ChipsFiltro
        titulo="Destacando"
        chips={ativoSel === null ? [] : [{ chave: "ativo", rotulo: "Ativo", valor: ativoSel.nome }]}
        onRemover={() => alternarAtivo(ativoSel?.codigo ?? "")}
        onLimpar={() => alternarAtivo(ativoSel?.codigo ?? "")}
      />
      <p className="visualmente-oculto" role="status">
        {anuncio}
      </p>

      <div className={estilosPainel.grade}>
        <BlocoGrafico
          ativos={dados.ativos}
          periodo={periodo}
          onPeriodo={(p) => {
            navegar(p, ativoSel?.codigo ?? null);
            setAnuncio(`Período: ${ROTULOS_PERIODO[p]}`);
          }}
          selecionado={ativoSel?.codigo ?? null}
          onAlternar={alternarAtivo}
          offline={offline}
        />
        <BlocoResumoDia />
      </div>

      <div className={`${estilosPainel.grade} ${estilosPainel.gradeDupla}`}>
        <BlocoAtivos
          ativos={dados.ativos}
          selecionado={ativoSel?.codigo ?? null}
          onAlternar={alternarAtivo}
          onEditar={editar}
        />
        <BlocoManchetes onEditar={editar} />
      </div>
      {folha}
    </div>
  );
}
