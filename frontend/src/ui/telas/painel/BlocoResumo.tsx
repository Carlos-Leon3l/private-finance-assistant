/**
 * Blocos que dependem de `/resumo` (cartoes, avisos e gastos por categoria). Os dois usam a
 * mesma chave de cache: uma requisicao so. Valores exatamente como vieram da API.
 */
import { Link } from "react-router";
import {
  caminhoPossiveisDuplicatas,
  caminhoRevisarPendentes,
  caminhoTransacoes,
  gastosPorCategoria,
  plural,
  rotuloMes,
  rotuloMesTitulo,
  soNeutras,
} from "../../../nucleo/dominio/meses";
import { Aviso } from "../../componentes/Aviso";
import { Cartao } from "../../componentes/Cartao";
import { CartaoMetrica } from "../../componentes/CartaoMetrica";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { BarrasHorizontais } from "../../graficos";
import { useResumo } from "../../hooks";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

export interface PropsBlocoMetricas {
  readonly mes: string;
  readonly offline: boolean;
  readonly transicao: boolean;
}

export function BlocoMetricas({ mes, offline, transicao }: PropsBlocoMetricas) {
  const resumo = useResumo(mes);

  if (resumo.isError) {
    return (
      <section className={estilos.bloco} aria-label="Totais do mês">
        <ErroComRetentativa
          nivel={2}
          titulo="Não consegui carregar os totais do mês"
          mensagem={mensagemDeErro(resumo.error, offline)}
          tentando={resumo.isFetching}
          onTentarNovamente={() => void resumo.refetch()}
        />
      </section>
    );
  }

  const r = resumo.data;
  const carregando = r === undefined;

  return (
    <section className={estilos.bloco} aria-label="Totais do mês" aria-busy={carregando}>
      <div className={estilos.metricas}>
        <CartaoMetrica
          heroi
          rotulo="Saldo do mês"
          centavos={r?.saldo_mes ?? 0}
          carregando={carregando}
          {...(r?.no_vermelho === true ? { selo: <Selo tom="saida">No vermelho</Selo> } : {})}
        />
        <CartaoMetrica rotulo="Entradas" centavos={r?.entradas ?? 0} carregando={carregando} />
        <CartaoMetrica
          rotulo="Saídas"
          centavos={r?.saidas ?? 0}
          negativoComoSaida={false}
          carregando={carregando}
        />
      </div>

      {r !== undefined && soNeutras(r) ? (
        <p className={estilos.nota}>
          Só movimentações neutras neste mês (transferências, aplicações): entradas e saídas ficam
          zeradas.
        </p>
      ) : null}

      {r !== undefined && (r.sem_categoria.quantidade > 0 || r.possiveis_duplicatas > 0) ? (
        <div className={estilos.avisos}>
          {r.sem_categoria.quantidade > 0 ? (
            <Aviso tom="alerta">
              {/* O total inclui as que a IA ainda vai classificar (na fila): o texto nao
                  promete que todas aparecem no atalho de pendentes. */}
              <p>
                {plural(r.sem_categoria.quantidade, "transação", "transações")} ainda sem categoria
                em {rotuloMes(mes)} — parte delas pode ainda estar com a IA.
              </p>
              <p className={estilos.atalhos}>
                <Link
                  className={estilos.atalho}
                  to={caminhoRevisarPendentes(mes)}
                  viewTransition={transicao}
                >
                  Revisar pendentes
                </Link>
                <Link
                  className={estilos.atalho}
                  to={caminhoTransacoes({ mes })}
                  viewTransition={transicao}
                >
                  Ver todas do mês
                </Link>
              </p>
            </Aviso>
          ) : null}
          {r.possiveis_duplicatas > 0 ? (
            <Aviso tom="alerta">
              <p>
                {plural(r.possiveis_duplicatas, "possível duplicata", "possíveis duplicatas")} em{" "}
                {rotuloMes(mes)}: confira se o mesmo lançamento não entrou duas vezes.
              </p>
              <Link
                className={estilos.atalho}
                to={caminhoPossiveisDuplicatas(mes)}
                viewTransition={transicao}
              >
                Revisar possíveis duplicatas
              </Link>
            </Aviso>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function BlocoGastos({ mes, offline }: { readonly mes: string; readonly offline: boolean }) {
  const resumo = useResumo(mes);

  if (resumo.isError) {
    return (
      <Cartao>
        <ErroComRetentativa
          nivel={2}
          titulo="Não consegui carregar os gastos por categoria"
          mensagem={mensagemDeErro(resumo.error, offline)}
          tentando={resumo.isFetching}
          onTentarNovamente={() => void resumo.refetch()}
        />
      </Cartao>
    );
  }

  if (resumo.data === undefined) {
    return (
      <Cartao>
        <div className={estilos.esqueletoGrafico} aria-busy="true">
          <p className="visualmente-oculto">Carregando gastos por categoria</p>
          <Skeleton largura="55%" altura="1.4rem" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} largura="100%" altura="2.25rem" />
          ))}
        </div>
      </Cartao>
    );
  }

  const itens = gastosPorCategoria(resumo.data);
  if (itens.length === 0) {
    return (
      <Cartao titulo="Gastos por categoria">
        <p className={estilos.nota}>Nenhum gasto em {rotuloMes(mes)}.</p>
      </Cartao>
    );
  }
  return (
    <Cartao>
      <BarrasHorizontais
        titulo="Gastos por categoria"
        descricao={`${rotuloMesTitulo(mes)} · maiores primeiro`}
        itens={itens}
        rotuloColuna="Gasto"
      />
    </Cartao>
  );
}
