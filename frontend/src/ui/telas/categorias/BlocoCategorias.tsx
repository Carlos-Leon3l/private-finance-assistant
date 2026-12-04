import { useId } from "react";
import type { Categoria } from "../../../nucleo";
import {
  agruparPorTipo,
  permissoesCategoria,
  soCategoriasPadrao,
} from "../../../nucleo/dominio/categorias";
import { formatarMetaReais } from "../../../nucleo/dominio/orcamentos";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { EstadoVazio } from "../../componentes/Estados";
import { Selo } from "../../componentes/Selo";
import estilos from "./Categorias.module.css";

export interface AcoesCategoria {
  readonly onRenomear: (c: Categoria) => void;
  readonly onAlternar: (c: Categoria) => void;
  readonly onExcluir: (c: Categoria) => void;
  readonly onCriar: () => void;
}

export interface PropsBlocoCategorias extends AcoesCategoria {
  readonly categorias: readonly Categoria[];
  readonly offline: boolean;
  /** A linha tem ativar/desativar em envio (o botao dela fica ocupado). */
  readonly ocupada: (id: number) => boolean;
  /** Metas por categoria (centavos). `undefined`: ainda carregando ou indisponivel. */
  readonly metas?: ReadonlyMap<number, number> | undefined;
}

function LinhaCategoria({
  categoria: c,
  offline,
  alternando,
  meta,
  onRenomear,
  onAlternar,
  onExcluir,
}: Omit<AcoesCategoria, "onCriar"> & {
  readonly categoria: Categoria;
  readonly offline: boolean;
  readonly alternando: boolean;
  readonly meta: number | undefined;
}) {
  const idMotivo = useId();
  const permissoes = permissoesCategoria(c);
  const motivo = permissoes.motivo;
  const descrito = motivo === undefined ? undefined : idMotivo;
  return (
    <li className={`${estilos.item} ${c.ativa ? "" : estilos.itemInativo}`}>
      <div className={estilos.info}>
        <span className={estilos.nome}>{c.nome}</span>
        <span className={estilos.selos}>
          {c.protegida ? (
            <Selo tom="neutro" icone="info">
              Protegida
            </Selo>
          ) : null}
          {c.padrao ? (
            <Selo tom="neutro" icone={null}>
              Padrão
            </Selo>
          ) : null}
          {c.ativa ? null : (
            <Selo tom="alerta" icone="neutro">
              Inativa
            </Selo>
          )}
        </span>
        {meta === undefined ? null : (
          <p className={estilos.meta}>Meta {formatarMetaReais(meta)}/mês</p>
        )}
        {motivo === undefined ? null : (
          <p id={idMotivo} className={estilos.motivo}>
            {motivo}
          </p>
        )}
      </div>
      <div className={estilos.acoes}>
        <Botao
          variante="fantasma"
          disabled={!permissoes.renomear || offline}
          aria-label={`Editar ${c.nome}`}
          aria-describedby={descrito}
          onClick={() => onRenomear(c)}
        >
          Editar
        </Botao>
        <Botao
          variante="fantasma"
          disabled={!permissoes.alternarAtiva || offline}
          carregando={alternando}
          aria-label={`${c.ativa ? "Desativar" : "Ativar"} ${c.nome}`}
          aria-describedby={descrito}
          onClick={() => onAlternar(c)}
        >
          {c.ativa ? "Desativar" : "Ativar"}
        </Botao>
        <Botao
          variante="fantasma"
          className={estilos.botaoPerigo}
          disabled={!permissoes.excluir || offline}
          aria-label={`Excluir ${c.nome}`}
          aria-describedby={descrito}
          onClick={() => onExcluir(c)}
        >
          Excluir
        </Botao>
      </div>
    </li>
  );
}

/** Categorias em 3 cartoes (saida, entrada, neutra), com o estado "so padrao". */
export function BlocoCategorias({
  categorias,
  offline,
  ocupada,
  metas,
  onCriar,
  ...acoes
}: PropsBlocoCategorias) {
  if (categorias.length === 0) {
    return (
      <EstadoVazio
        titulo="Nenhuma categoria ainda"
        descricao="Crie a primeira para começar a organizar as transações."
        acao={{ rotulo: "Criar categoria", onClick: onCriar }}
      />
    );
  }
  return (
    <>
      {soCategoriasPadrao(categorias) ? (
        <div className={estilos.soPadrao}>
          <p>
            Por enquanto você só tem as <strong>categorias padrão</strong>. Crie as suas para
            separar os gastos do seu jeito.
          </p>
          <Botao variante="secundario" onClick={onCriar} disabled={offline}>
            Criar minha categoria
          </Botao>
        </div>
      ) : null}
      <div className={estilos.grupos}>
        {agruparPorTipo(categorias).map((g) => (
          <Cartao
            key={g.tipo}
            titulo={g.rotulo}
            extra={
              <span className={`${estilos.contagem} numero`}>
                {g.itens.length}
                <span className="visualmente-oculto">
                  {g.itens.length === 1 ? " categoria" : " categorias"}
                </span>
              </span>
            }
          >
            <p className={estilos.descricaoGrupo}>{g.descricao}</p>
            {g.itens.length === 0 ? (
              <p className={estilos.nota}>Nenhuma categoria deste tipo.</p>
            ) : (
              <ul className={estilos.lista}>
                {g.itens.map((c) => (
                  <LinhaCategoria
                    key={c.id}
                    categoria={c}
                    offline={offline}
                    alternando={ocupada(c.id)}
                    meta={metas?.get(c.id)}
                    {...acoes}
                  />
                ))}
              </ul>
            )}
          </Cartao>
        ))}
      </div>
    </>
  );
}
