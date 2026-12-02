import { memo } from "react";
import type { Transacao } from "../../../nucleo/api/endpoints";
import { formatarDataCivil, tentarLerDataCivil } from "../../../nucleo/dominio/datas";
import {
  type DescricaoOrigem,
  descreverOrigem,
  descreverValor,
} from "../../../nucleo/dominio/transacoes";
import { Icone, type NomeIcone } from "../../componentes/Icone";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import estilos from "./Transacoes.module.css";

function dataCurta(iso: string): string {
  const d = tentarLerDataCivil(iso);
  return d === null ? iso : formatarDataCivil(d);
}

function iconeOrigem(t: Pick<Transacao, "origem" | "categoria_id">, o: DescricaoOrigem): NomeIcone {
  if (o.tom === "alerta") {
    return "alerta";
  }
  if (t.categoria_id === null) {
    return "repetir";
  }
  switch (t.origem) {
    case "ia":
      return "ia";
    case "usuario":
      return "check";
    default:
      return "categorias";
  }
}

export interface PropsItemTransacao {
  readonly transacao: Transacao;
  /** Nome da categoria atual (ou `undefined` sem categoria / ainda carregando nomes). */
  readonly nomeCategoria: string | undefined;
  readonly onAbrir: (t: Transacao) => void;
}

/**
 * Uma linha da lista. `memo`: digitar na busca ou abrir a folha nao redesenha as linhas
 * (as props so mudam quando a propria transacao ou o nome da categoria mudam).
 */
export const ItemTransacao = memo(function ItemTransacao({
  transacao: t,
  nomeCategoria,
  onAbrir,
}: PropsItemTransacao) {
  const valor = descreverValor(t.valor_centavos);
  const origem = descreverOrigem(t);
  return (
    <li className={estilos.item}>
      <button
        type="button"
        className={estilos.linha}
        aria-haspopup="dialog"
        onClick={() => onAbrir(t)}
      >
        <span className={estilos.principal}>
          <span className={estilos.descricao} title={t.descricao}>
            {t.descricao}
          </span>
          <span className={estilos.meta}>
            <time className={`${estilos.data} numero`} dateTime={t.data}>
              {dataCurta(t.data)}
            </time>
            {nomeCategoria === undefined ? null : (
              <span className={estilos.categoria}>{nomeCategoria}</span>
            )}
            <Selo tom={origem.tom} icone={iconeOrigem(t, origem)}>
              <span aria-hidden="true">{origem.rotulo}</span>
              <span className="visualmente-oculto">{origem.completo}</span>
            </Selo>
            {t.possivel_duplicata ? (
              <Selo tom="alerta" icone="alerta">
                Possível duplicata
              </Selo>
            ) : null}
          </span>
        </span>
        <span className={`${estilos.valor} ${estilos[valor.tom]} numero`}>
          <Icone
            nome={valor.tom === "entrada" ? "sobe" : valor.tom === "saida" ? "desce" : "neutro"}
            tamanho={16}
          />
          <span aria-hidden="true">{valor.texto}</span>
          <span className="visualmente-oculto">{valor.completo}</span>
        </span>
      </button>
    </li>
  );
});

export interface PropsListaTransacoes {
  readonly itens: readonly Transacao[];
  readonly nomes: ReadonlyMap<number, string>;
  readonly onAbrir: (t: Transacao) => void;
}

export const ListaTransacoes = memo(function ListaTransacoes({
  itens,
  nomes,
  onAbrir,
}: PropsListaTransacoes) {
  return (
    <ul className={estilos.lista}>
      {itens.map((t) => (
        <ItemTransacao
          key={t.id}
          transacao={t}
          nomeCategoria={t.categoria_id === null ? undefined : nomes.get(t.categoria_id)}
          onAbrir={onAbrir}
        />
      ))}
    </ul>
  );
});

const LINHAS_ESQUELETO = [0, 1, 2, 3, 4, 5];

/** Esqueleto com as MESMAS alturas da linha real (sem salto de layout). */
export function EsqueletoLista() {
  return (
    <div className={estilos.lista} aria-busy="true">
      <p className="visualmente-oculto" role="status">
        Carregando transações
      </p>
      {LINHAS_ESQUELETO.map((i) => (
        <div key={i} className={`${estilos.linha} ${estilos.linhaEsqueleto}`}>
          <span className={estilos.principal}>
            <Skeleton largura="70%" altura="1.25rem" />
            <Skeleton largura="45%" altura="1rem" />
          </span>
          <Skeleton largura="5.5rem" altura="1.25rem" />
        </div>
      ))}
    </div>
  );
}
