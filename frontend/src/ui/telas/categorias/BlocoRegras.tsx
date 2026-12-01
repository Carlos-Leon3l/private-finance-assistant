import type { Regra } from "../../../nucleo";
import type { LinhaRegra } from "../../../nucleo/dominio/categorias";
import { ROTULOS_SINAL } from "../../../nucleo/dominio/categorias";
import { Botao } from "../../componentes/Botao";
import { EstadoVazio } from "../../componentes/Estados";
import { Selo } from "../../componentes/Selo";
import estilos from "./Categorias.module.css";

export interface PropsBlocoRegras {
  readonly linhas: readonly LinhaRegra[];
  readonly offline: boolean;
  /** A regra tem ativar/desativar em envio (o botao dela fica ocupado). */
  readonly ocupada: (id: number) => boolean;
  readonly onAlternar: (r: Regra) => void;
  readonly onExcluir: (r: Regra) => void;
  readonly onIrParaTransacoes: () => void;
}

/** Regras automaticas: padrao, sinal e categoria de destino. */
export function BlocoRegras({
  linhas,
  offline,
  ocupada,
  onAlternar,
  onExcluir,
  onIrParaTransacoes,
}: PropsBlocoRegras) {
  if (linhas.length === 0) {
    return (
      <EstadoVazio
        nivel={3}
        titulo="Nenhuma regra ainda"
        descricao="Uma regra nasce quando você corrige a categoria de uma transação e marca “criar regra para as próximas”."
        acao={{ rotulo: "Ir para Transações", onClick: onIrParaTransacoes }}
      />
    );
  }
  return (
    <ul className={estilos.lista}>
      {linhas.map(({ regra: r, nomeCategoria }) => (
        <li key={r.id} className={`${estilos.item} ${r.ativa ? "" : estilos.itemInativo}`}>
          <div className={estilos.info}>
            <p className={estilos.padrao}>
              <span className="visualmente-oculto">Padrão: </span>
              <q>{r.padrao}</q>
            </p>
            <p className={estilos.destinoRegra}>
              <Selo tom={r.sinal === "debito" ? "saida" : "entrada"}>{ROTULOS_SINAL[r.sinal]}</Selo>
              <span aria-hidden="true" className={estilos.seta}>
                →
              </span>
              <span className="visualmente-oculto">vai para</span>
              <span className={estilos.nomeCategoria}>{nomeCategoria}</span>
              {r.ativa ? null : (
                <Selo tom="alerta" icone="neutro">
                  Inativa
                </Selo>
              )}
            </p>
          </div>
          <div className={estilos.acoes}>
            <Botao
              variante="fantasma"
              disabled={offline}
              carregando={ocupada(r.id)}
              aria-label={`${r.ativa ? "Desativar" : "Ativar"} regra ${r.padrao}`}
              onClick={() => onAlternar(r)}
            >
              {r.ativa ? "Desativar" : "Ativar"}
            </Botao>
            <Botao
              variante="fantasma"
              className={estilos.botaoPerigo}
              disabled={offline}
              aria-label={`Excluir regra ${r.padrao}`}
              onClick={() => onExcluir(r)}
            >
              Excluir
            </Botao>
          </div>
        </li>
      ))}
    </ul>
  );
}
