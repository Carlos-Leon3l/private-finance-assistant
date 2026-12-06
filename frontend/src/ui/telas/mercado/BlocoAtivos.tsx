/**
 * Lista de ativos acompanhados: ultimo fechamento, variacao no dia e em 12 meses (prontas da
 * API) e sparkline. Cada linha e um botao: destaca a linha do ativo no grafico (filtro cruzado).
 * Um selo diz de qual lista o ativo vem (da casa ou a minha).
 */
import type { AtivoMercado } from "../../../nucleo/api/endpoints";
import { formatarDataMercado } from "../../../nucleo/mercado";
import { Cartao } from "../../componentes/Cartao";
import { Selo } from "../../componentes/Selo";
import { Sparkline } from "../../componentes/Sparkline";
import estilosPainel from "../painel/Painel.module.css";
import { corDoAtivo, valorDoAtivo } from "./apoio";
import estilos from "./Mercado.module.css";
import { VariacaoMercado } from "./Variacao";

/** De qual lista o ativo vem: icone + texto (a cor nunca e o unico sinal). */
function SeloDaOrigem({ escopo }: { readonly escopo: AtivoMercado["escopo"] }) {
  return escopo === "pessoal" ? (
    <Selo tom="neutro" icone="pessoa">
      Minha lista
    </Selo>
  ) : (
    <Selo tom="neutro" icone="casa">
      Da casa
    </Selo>
  );
}

function SeloDoAtivo({ ativo }: { readonly ativo: AtivoMercado }) {
  if (ativo.situacao === "nao_encontrado") {
    return <Selo tom="alerta">Código não encontrado</Selo>;
  }
  if (ativo.situacao === "indisponivel") {
    return <Selo tom="alerta">Fonte indisponível</Selo>;
  }
  if (ativo.estado === "sem_dados") {
    return <Selo tom="neutro">Sem dados ainda</Selo>;
  }
  if (ativo.estado === "desatualizado") {
    return <Selo tom="alerta">Desatualizado · {formatarDataMercado(ativo.data_referencia)}</Selo>;
  }
  return null;
}

export function BlocoAtivos({
  ativos,
  selecionado,
  onAlternar,
  onEditar,
}: {
  readonly ativos: readonly AtivoMercado[];
  readonly selecionado: string | null;
  readonly onAlternar: (codigo: string) => void;
  readonly onEditar: () => void;
}) {
  if (ativos.length === 0) {
    return (
      <Cartao titulo="Ativos">
        <p className={estilosPainel.nota}>
          Nenhum ativo acompanhado.{" "}
          <button type="button" className={estilosPainel.voltar} onClick={onEditar}>
            Adicionar ativos
          </button>
        </p>
      </Cartao>
    );
  }
  return (
    <Cartao titulo="Ativos">
      <p className={estilosPainel.subtitulo}>Toque num ativo para destacá-lo no gráfico.</p>
      <ul className={estilos.ativos}>
        {ativos.map((a, i) => (
          <li key={a.id}>
            <button
              type="button"
              className={estilos.ativo}
              aria-pressed={selecionado === a.codigo}
              data-ativo={a.codigo}
              onClick={() => onAlternar(a.codigo)}
            >
              <span className={estilos.nomeAtivo}>
                <span
                  className={estilos.ponto}
                  style={{ background: corDoAtivo(i) }}
                  aria-hidden="true"
                />
                <span>{a.nome}</span>
                <span className={estilos.codigo}>{a.codigo}</span>
                <SeloDaOrigem escopo={a.escopo} />
                <SeloDoAtivo ativo={a} />
              </span>
              <span className={`${estilos.valorAtivo} numero`}>
                {a.ultimo_valor_e4 === null ? "—" : valorDoAtivo(a)}
              </span>
              <span className={estilos.variacoes}>
                <VariacaoMercado rotulo="Dia" taxaE4={a.variacao_dia_e4} />
                <VariacaoMercado rotulo="12 meses" taxaE4={a.variacao_12m_e4} />
              </span>
              {a.sparkline_e4.length > 1 ? (
                <Sparkline
                  className={estilos.tendenciaAtivo}
                  valores={a.sparkline_e4}
                  cor={corDoAtivo(i)}
                  incluirZero={false}
                />
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}
