/**
 * Painel do mes (RF-03). Mes padrao = mais recente COM movimento (`/meses`); `?mes=AAAA-MM`
 * escolhe outro (invalido ou sem movimento cai no padrao, sem quebrar). Cartoes e gastos vem
 * de `/resumo`; a evolucao vem de `/meses` (mesma funcao de dominio no backend). Nada e
 * recalculado aqui. Cada bloco tem carregando/erro proprios.
 */
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import type { DataCivil, Mes } from "../../../nucleo";
import {
  caminhoTransacoes,
  ehMesValido,
  escolherMes,
  ordenarMaisRecentes,
  rotuloMes,
  rotuloMesTitulo,
  type SituacaoMes,
  situacaoDoMes,
} from "../../../nucleo/dominio/meses";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import estilosBotao from "../../componentes/Botao.module.css";
import { Seletor } from "../../componentes/Campo";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { useMeses } from "../../hooks";
import { BlocoEvolucao } from "./BlocoEvolucao";
import { BlocoGastos, BlocoMetricas } from "./BlocoResumo";
import { mensagemDeErro } from "./mensagens";
import estilos from "./Painel.module.css";

/** Hoje no fuso do usuario, como data civil (so para saber o mes "em andamento"). */
function hoje(): DataCivil {
  const agora = new Date();
  return { ano: agora.getFullYear(), mes: agora.getMonth() + 1, dia: agora.getDate() };
}

function Cabecalho({ children, extra }: { children?: ReactNode; extra?: ReactNode }) {
  return (
    <header className={estilos.cabecalho}>
      <div className={estilos.titulos}>
        <h1>Painel</h1>
        {children}
      </div>
      {extra}
    </header>
  );
}

function Carregando() {
  return (
    <div className={estilos.pagina} aria-busy="true">
      <Cabecalho>
        <Skeleton largura="11rem" altura="1.5rem" />
      </Cabecalho>
      <p className="visualmente-oculto" role="status">
        Carregando o painel
      </p>
      <div className={estilos.metricas} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className={estilos.esqueletoCartao}>
            <Skeleton largura="40%" altura="1rem" />
            <Skeleton largura="70%" altura="2.75rem" />
          </div>
        ))}
      </div>
      <div className={estilos.graficos} aria-hidden="true">
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
        <Skeleton forma="bloco" largura="100%" altura="18rem" />
      </div>
    </div>
  );
}

function notasDoMes({ emAndamento, inicioHistorico, fimHistorico, periodo }: SituacaoMes) {
  const notas: string[] = [];
  if (periodo.parcial && periodo.texto !== null) {
    notas.push(`Mês parcial: ${periodo.texto}.`);
  }
  if (emAndamento) {
    notas.push("O mês ainda não acabou: os totais mudam a cada novo extrato.");
  }
  if (inicioHistorico && fimHistorico) {
    notas.push("É o único mês importado e pode estar incompleto.");
  } else if (inicioHistorico) {
    notas.push("Meses anteriores não foram importados; este pode estar incompleto.");
  } else if (fimHistorico) {
    notas.push("Meses seguintes ainda não foram importados; este pode estar incompleto.");
  }
  return notas;
}

function SituacaoDoMes({ situacao }: { situacao: SituacaoMes }) {
  const { emAndamento, inicioHistorico, fimHistorico } = situacao;
  const notas = notasDoMes(situacao);
  const temSelo = emAndamento || inicioHistorico || fimHistorico;
  if (!temSelo && notas.length === 0) {
    return null;
  }
  return (
    <div className={estilos.situacao}>
      {temSelo ? (
        <ul className={estilos.selos} aria-label="Situação do mês">
          {emAndamento ? (
            <li>
              <Selo tom="alerta" icone="info">
                Mês em andamento
              </Selo>
            </li>
          ) : null}
          {inicioHistorico ? (
            <li>
              <Selo tom="neutro">Início do histórico importado</Selo>
            </li>
          ) : null}
          {fimHistorico ? (
            <li>
              <Selo tom="neutro">Fim do histórico importado</Selo>
            </li>
          ) : null}
        </ul>
      ) : null}
      {notas.map((n) => (
        <p key={n} className={estilos.nota}>
          {n}
        </p>
      ))}
    </div>
  );
}

export default function Painel() {
  const meses = useMeses();
  const offline = useOffline();
  const [parametros, setParametros] = useSearchParams();
  const pedido = parametros.get("mes");
  const transicao = transicaoDePaginaDisponivel();

  if (meses.isPending) {
    return <Carregando />;
  }

  if (meses.isError) {
    return (
      <div className={estilos.pagina}>
        <Cabecalho />
        <ErroComRetentativa
          mensagem={mensagemDeErro(meses.error, offline)}
          tentando={meses.isFetching}
          onTentarNovamente={() => void meses.refetch()}
        />
      </div>
    );
  }

  const lista: Mes[] = ordenarMaisRecentes(meses.data);
  const mes = escolherMes(lista, pedido);

  if (mes === undefined) {
    return (
      <div className={estilos.pagina}>
        <Cabecalho />
        <EstadoVazio
          titulo="Importe seu primeiro extrato"
          descricao="Com um extrato, o painel mostra entradas, saídas, para onde foi o dinheiro e a evolução mês a mês."
        >
          <Link
            to="/importar"
            viewTransition={transicao}
            className={`${estilosBotao.botao} ${estilosBotao.primario}`}
          >
            Importar primeiro extrato
          </Link>
        </EstadoVazio>
      </div>
    );
  }

  const dataDeHoje = hoje();
  const situacao = situacaoDoMes(lista, mes, dataDeHoje);
  const pedidoIgnorado = pedido !== null && pedido !== mes;

  return (
    <div className={estilos.pagina}>
      <Cabecalho
        extra={
          <Seletor
            className={estilos.seletorMes}
            rotulo="Mês"
            value={mes}
            onChange={(e) => {
              const proximo = new URLSearchParams(parametros);
              proximo.set("mes", e.target.value);
              setParametros(proximo);
            }}
            opcoes={lista.map((m) => ({ valor: m.mes, rotulo: rotuloMesTitulo(m.mes) }))}
          />
        }
      >
        <p className={estilos.mesAtual}>{rotuloMesTitulo(mes)}</p>
      </Cabecalho>

      <SituacaoDoMes situacao={situacao} />

      {pedidoIgnorado ? (
        <Aviso tom="info">
          {ehMesValido(pedido)
            ? "Não há movimentos importados no mês pedido no endereço;"
            : "O mês pedido no endereço não é válido;"}{" "}
          mostrando {rotuloMes(mes)}.
        </Aviso>
      ) : null}

      <BlocoMetricas mes={mes} offline={offline} transicao={transicao} />

      <div className={estilos.graficos}>
        <BlocoGastos mes={mes} offline={offline} />
        <BlocoEvolucao meses={lista} mes={mes} hoje={dataDeHoje} />
      </div>

      <p className={estilos.rodape}>
        <Link to={caminhoTransacoes({ mes })} viewTransition={transicao}>
          Ver as transações de {rotuloMes(mes)}
        </Link>
      </p>
    </div>
  );
}
