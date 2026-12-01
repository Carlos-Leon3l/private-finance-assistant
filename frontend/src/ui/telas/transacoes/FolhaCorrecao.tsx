import { type FormEvent, useId, useState } from "react";
import type { Categoria, Transacao } from "../../../nucleo/api/endpoints";
import type { components } from "../../../nucleo/api/schema";
import { formatarDataCivil, tentarLerDataCivil } from "../../../nucleo/dominio/datas";
import {
  descreverOrigem,
  descreverValor,
  percentualConfianca,
} from "../../../nucleo/dominio/transacoes";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Folha } from "../../componentes/Folha";
import { Skeleton } from "../../componentes/Skeleton";
import estilos from "./Transacoes.module.css";

type TipoCategoria = components["schemas"]["TipoCategoria"];

const ROTULO_GRUPO: Readonly<Record<TipoCategoria, string>> = {
  saida: "Saídas",
  entrada: "Entradas",
  neutra: "Neutras (transferências, aplicações)",
};

/** Grupo mais provavel primeiro: saida para debito, entrada para credito; neutras no meio. */
function ordemGrupos(t: Transacao): readonly TipoCategoria[] {
  return t.valor_centavos >= 0 ? ["entrada", "neutra", "saida"] : ["saida", "neutra", "entrada"];
}

function dataCurta(iso: string): string {
  const d = tentarLerDataCivil(iso);
  return d === null ? iso : formatarDataCivil(d);
}

export interface PropsFolhaCorrecao {
  readonly aberta: boolean;
  readonly onFechar: () => void;
  /** Ultima transacao aberta (continua desenhada durante a animacao de saida). */
  readonly transacao: Transacao | null;
  /** Categorias ATIVAS (as unicas aceitas pela API). */
  readonly categorias: readonly Categoria[] | undefined;
  readonly categoriasComErro: boolean;
  readonly onRecarregarCategorias: () => void;
  readonly nomes: ReadonlyMap<number, string>;
  readonly enviando: boolean;
  /** Mensagem do erro da ultima tentativa (em portugues, do nucleo). */
  readonly erro: string | undefined;
  readonly offline: boolean;
  readonly onSalvar: (categoriaId: number, criarRegra: boolean) => void;
  /** Muda a cada abertura da folha: a escolha recomeca do estado atual da transacao. */
  readonly abertura: number;
}

interface Escolha {
  readonly categoriaId: number | undefined;
  readonly criarRegra: boolean;
}

function escolhaInicial(t: Transacao, categorias: readonly Categoria[] | undefined): Escolha {
  const candidata = t.categoria_id ?? t.sugestao_categoria_id ?? undefined;
  const valida =
    candidata !== undefined &&
    (categorias === undefined || categorias.some((c) => c.id === candidata))
      ? candidata
      : undefined;
  return { categoriaId: valida, criarRegra: true };
}

function idFormulario(t: Transacao): string {
  return `corrigir-transacao-${t.id}`;
}

type PropsInternas = PropsFolhaCorrecao & {
  readonly transacao: Transacao;
  readonly escolha: Escolha;
  readonly setEscolha: (e: Escolha) => void;
};

export function FolhaCorrecao(props: PropsFolhaCorrecao) {
  const { aberta, onFechar, transacao, abertura, categorias } = props;
  // A escolha recomeca a cada abertura (corpo e rodape sao irmaos e leem daqui).
  const [guardada, setGuardada] = useState<{ abertura: number; escolha: Escolha } | null>(null);
  if (transacao === null) {
    return null;
  }
  const base =
    guardada !== null && guardada.abertura === abertura
      ? guardada.escolha
      : escolhaInicial(transacao, categorias);
  // Se as categorias ativas acabaram de carregar e a escolha herdada e inativa, limpa o ID.
  const escolha =
    base.categoriaId !== undefined &&
    categorias !== undefined &&
    !categorias.some((c) => c.id === base.categoriaId)
      ? { ...base, categoriaId: undefined }
      : base;
  const setEscolha = (e: Escolha) => setGuardada({ abertura, escolha: e });
  const internas = { ...props, transacao, escolha, setEscolha };
  const valor = descreverValor(transacao.valor_centavos);
  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Corrigir categoria"
      descricao={`${transacao.descricao} · ${dataCurta(transacao.data)} · ${valor.texto}`}
      rodape={<Rodape {...internas} />}
    >
      <Corpo {...internas} />
    </Folha>
  );
}

function Corpo({
  transacao: t,
  categorias,
  categoriasComErro,
  onRecarregarCategorias,
  nomes,
  erro,
  offline,
  enviando,
  onSalvar,
  escolha,
  setEscolha,
}: PropsInternas) {
  const idNome = useId();
  const idDicaRegra = useId();
  const origem = descreverOrigem(t);
  const atual = t.categoria_id === null ? undefined : nomes.get(t.categoria_id);
  const sugestao =
    t.categoria_id === null && t.sugestao_categoria_id !== null
      ? nomes.get(t.sugestao_categoria_id)
      : undefined;
  const confianca = percentualConfianca(t.confianca);

  const aoEnviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (enviando || offline || escolha.categoriaId === undefined) {
      return;
    }
    onSalvar(escolha.categoriaId, escolha.criarRegra);
  };

  return (
    <form id={idFormulario(t)} className={estilos.formFolha} onSubmit={aoEnviar} noValidate>
      <p className={estilos.situacao}>
        {atual === undefined ? (
          <>
            <strong>Agora:</strong> {origem.completo.toLowerCase()}.
          </>
        ) : (
          <>
            <strong>Agora:</strong> {atual} ({origem.completo.toLowerCase()}).
          </>
        )}
        {sugestao === undefined ? null : (
          <>
            {" "}
            A IA sugeriu <strong>{sugestao}</strong>
            {confianca === null ? "" : `, com ${confianca}% de confiança`}.
          </>
        )}
      </p>

      {categoriasComErro && categorias === undefined ? (
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar as categorias"
          mensagem="Sem a lista de categorias não dá para corrigir. Tente de novo."
          onTentarNovamente={onRecarregarCategorias}
        />
      ) : categorias === undefined ? (
        <div className={estilos.opcoesEsqueleto} aria-busy="true">
          <p className="visualmente-oculto" role="status">
            Carregando categorias
          </p>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} largura="100%" altura="var(--alvo-toque)" forma="bloco" />
          ))}
        </div>
      ) : (
        <fieldset className={estilos.grupoCategorias} disabled={enviando}>
          <legend className={estilos.legenda}>Nova categoria</legend>
          {ordemGrupos(t).map((tipo) => {
            const doTipo = categorias
              .filter((c) => c.tipo === tipo)
              .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
            if (doTipo.length === 0) {
              return null;
            }
            return (
              <fieldset key={tipo} className={estilos.subgrupo}>
                <legend className={estilos.legendaGrupo}>{ROTULO_GRUPO[tipo]}</legend>
                <ul className={estilos.opcoes}>
                  {doTipo.map((c) => (
                    <li key={c.id}>
                      <label className={estilos.opcao}>
                        <input
                          type="radio"
                          name={idNome}
                          value={c.id}
                          checked={escolha.categoriaId === c.id}
                          data-autofoco={escolha.categoriaId === c.id ? "" : undefined}
                          onChange={() => setEscolha({ ...escolha, categoriaId: c.id })}
                        />
                        <span>{c.nome}</span>
                        {c.id === t.categoria_id ? (
                          <span className={estilos.atual}>atual</span>
                        ) : null}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            );
          })}
        </fieldset>
      )}

      <div className={estilos.regra}>
        <label className={estilos.opcao}>
          <input
            type="checkbox"
            checked={escolha.criarRegra}
            disabled={enviando}
            aria-describedby={idDicaRegra}
            onChange={(e) => setEscolha({ ...escolha, criarRegra: e.target.checked })}
          />
          <span>Criar regra para as próximas</span>
        </label>
        <p id={idDicaRegra} className={estilos.dicaRegra}>
          Transações com descrição parecida passam a cair nesta categoria, inclusive as que já estão
          aqui e não foram escolhidas por você.
        </p>
      </div>

      {offline ? (
        <Aviso tom="alerta">
          Sem conexão: dá para escolher, mas salvar só quando a rede voltar.
        </Aviso>
      ) : null}
      {erro === undefined ? null : <Aviso tom="erro">{erro} Nada foi alterado.</Aviso>}
    </form>
  );
}

function Rodape({ transacao: t, onFechar, enviando, offline, categorias, escolha }: PropsInternas) {
  return (
    <>
      <Botao variante="fantasma" onClick={onFechar}>
        Cancelar
      </Botao>
      <Botao
        type="submit"
        form={idFormulario(t)}
        carregando={enviando}
        disabled={
          !enviando && (offline || categorias === undefined || escolha.categoriaId === undefined)
        }
      >
        Salvar categoria
      </Botao>
    </>
  );
}
