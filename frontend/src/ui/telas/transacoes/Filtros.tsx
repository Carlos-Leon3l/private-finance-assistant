import { type FormEvent, memo, useEffect, useRef, useState } from "react";
import type { Categoria, Mes } from "../../../nucleo/api/endpoints";
import {
  ATRASO_BUSCA_MS,
  ESTADOS_TRANSACAO,
  ehEstadoTransacao,
  ehMes,
  type FiltrosTela,
  lerIdCategoria,
  normalizarBusca,
  ROTULOS_ESTADO,
  rotuloMes,
  TAMANHO_MAXIMO_BUSCA,
  temFiltroAlemDoMes,
} from "../../../nucleo/dominio/transacoes";
import { Botao } from "../../componentes/Botao";
import { Campo, type OpcaoSeletor, Seletor } from "../../componentes/Campo";
import { Icone } from "../../componentes/Icone";
import estilos from "./Transacoes.module.css";
import type { OpcoesAlteracao } from "./useFiltrosDaUrl";

type Alterar = (mudanca: (atual: FiltrosTela) => FiltrosTela, opcoes?: OpcoesAlteracao) => void;

const TODOS = "";

function sem<K extends keyof FiltrosTela>(f: FiltrosTela, chave: K): FiltrosTela {
  const { [chave]: _removido, ...resto } = f;
  return resto;
}

export interface PropsCampoBusca {
  readonly busca: string | undefined;
  readonly alterar: Alterar;
}

/**
 * Busca com estado LOCAL: cada tecla redesenha so este campo. A URL (e a consulta) so muda
 * depois de uma pausa na digitacao; so comecar uma busca empilha no historico, o resto
 * substitui (voltar nao passa letra por letra). Enter aplica na hora. Se a URL mudar por fora (voltar, limpar), o campo
 * acompanha.
 */
export const CampoBusca = memo(function CampoBusca({ busca, alterar }: PropsCampoBusca) {
  const [texto, setTexto] = useState(busca ?? "");
  const atual = useRef(texto);
  atual.current = texto;
  const timer = useRef<number | undefined>(undefined);
  const buscaNaUrl = useRef(busca);
  buscaNaUrl.current = busca;
  // Ultima busca que ESTE campo mandou para a URL e cujo eco ainda nao chegou (`null` =
  // nenhum). O eco pode chegar depois de a pessoa ja ter digitado de novo: nao e mudanca
  // "por fora" e nao pode apagar o texto novo nem cancelar a busca agendada.
  const ecoPendente = useRef<string | undefined | null>(null);

  useEffect(() => {
    const eco = ecoPendente.current === busca;
    ecoPendente.current = null;
    if (eco) {
      return;
    }
    if (normalizarBusca(atual.current) !== busca) {
      window.clearTimeout(timer.current);
      setTexto(busca ?? "");
    }
  }, [busca]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const aplicar = (valor: string) => {
    window.clearTimeout(timer.current);
    const normalizada = normalizarBusca(valor);
    // Historico: so a 1a busca (vazia -> preenchida) empilha, para "voltar" desfazer a busca
    // inteira; refinar ou apagar o texto substitui a entrada atual.
    const comecou = buscaNaUrl.current === undefined && normalizada !== undefined;
    if (normalizada !== buscaNaUrl.current) {
      ecoPendente.current = normalizada;
    }
    alterar((f) => (normalizada === undefined ? sem(f, "busca") : { ...f, busca: normalizada }), {
      substituir: !comecou,
    });
  };

  const aoDigitar = (valor: string) => {
    setTexto(valor);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => aplicar(valor), ATRASO_BUSCA_MS);
  };

  const aoEnviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    aplicar(texto);
  };

  return (
    <form className={estilos.busca} onSubmit={aoEnviar}>
      <Campo
        rotulo="Buscar na descrição"
        type="search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        maxLength={TAMANHO_MAXIMO_BUSCA}
        placeholder="Ex.: mercado"
        value={texto}
        onChange={(e) => aoDigitar(e.target.value)}
      />
    </form>
  );
});

export interface PropsFiltros {
  readonly filtros: FiltrosTela;
  readonly mes: string;
  readonly meses: readonly Mes[] | undefined;
  readonly categorias: readonly Categoria[] | undefined;
  readonly alterar: Alterar;
}

function opcoesMes(mes: string, meses: readonly Mes[] | undefined): OpcaoSeletor[] {
  // Um mes malformado vindo da API nao pode derrubar a tela: fica de fora.
  const lista = (meses ?? []).map((m) => m.mes).filter(ehMes);
  if (!lista.includes(mes)) {
    lista.push(mes);
  }
  return lista
    .sort((a, b) => (a < b ? 1 : a > b ? -1 : 0))
    .map((m) => ({ valor: m, rotulo: rotuloMes(m) }));
}

function opcoesCategoria(
  atual: number | undefined,
  categorias: readonly Categoria[] | undefined,
): OpcaoSeletor[] {
  const ordenadas = [...(categorias ?? [])].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const opcoes: OpcaoSeletor[] = [
    { valor: TODOS, rotulo: "Todas as categorias" },
    ...ordenadas.map((c) => ({
      valor: String(c.id),
      rotulo: c.ativa ? c.nome : `${c.nome} (inativa)`,
    })),
  ];
  if (atual !== undefined && !ordenadas.some((c) => c.id === atual)) {
    opcoes.push({
      valor: String(atual),
      rotulo: categorias === undefined ? "Carregando categorias…" : "Categoria não encontrada",
    });
  }
  return opcoes;
}

const OPCOES_ESTADO: readonly OpcaoSeletor[] = [
  { valor: TODOS, rotulo: "Todos os estados" },
  ...ESTADOS_TRANSACAO.map((e) => ({ valor: e, rotulo: ROTULOS_ESTADO[e] })),
];

export const Filtros = memo(function Filtros({
  filtros,
  mes,
  meses,
  categorias,
  alterar,
}: PropsFiltros) {
  const algumFiltro = temFiltroAlemDoMes(filtros);
  return (
    <div className={estilos.filtros}>
      <Seletor
        className={estilos.filtroMes}
        rotulo="Mês"
        value={mes}
        opcoes={opcoesMes(mes, meses)}
        onChange={(e) => {
          const valor = e.target.value;
          alterar((f) => ({ ...f, mes: valor }));
        }}
      />
      <Seletor
        rotulo="Categoria"
        value={filtros.categoria === undefined ? TODOS : String(filtros.categoria)}
        opcoes={opcoesCategoria(filtros.categoria, categorias)}
        onChange={(e) => {
          const id = lerIdCategoria(e.target.value);
          alterar((f) => (id === undefined ? sem(f, "categoria") : { ...f, categoria: id }));
        }}
      />
      <Seletor
        rotulo="Estado"
        value={filtros.estado ?? TODOS}
        opcoes={OPCOES_ESTADO}
        onChange={(e) => {
          const valor = e.target.value;
          alterar((f) => (ehEstadoTransacao(valor) ? { ...f, estado: valor } : sem(f, "estado")));
        }}
      />
      <CampoBusca busca={filtros.busca} alterar={alterar} />
      <label className={estilos.filtroDuplicatas}>
        <input
          type="checkbox"
          checked={filtros.duplicatas === true}
          onChange={(e) => {
            const marcado = e.target.checked;
            alterar((f) => (marcado ? { ...f, duplicatas: true } : sem(f, "duplicatas")));
          }}
        />
        <span>Só possíveis duplicatas</span>
      </label>
      {algumFiltro ? (
        <div className={estilos.limpar}>
          <Botao
            variante="fantasma"
            icone={<Icone nome="fechar" tamanho={18} />}
            onClick={() => alterar((f) => (f.mes === undefined ? {} : { mes: f.mes }))}
          >
            Limpar filtros
          </Botao>
        </div>
      ) : null}
    </div>
  );
});
