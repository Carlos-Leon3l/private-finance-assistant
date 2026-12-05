import type { ReactNode } from "react";
import { formatarCentavos } from "../../nucleo";
import cartao from "./Cartao.module.css";
import { Icone } from "./Icone";
import { Skeleton } from "./Skeleton";
import { Sparkline } from "./Sparkline";

export interface VariacaoMetrica {
  /** Texto pronto (a conta e feita fora), ex.: "12%" ou "R$ 312,40 a mais". */
  readonly texto: string;
  readonly direcao: "sobe" | "desce" | "neutro";
  /** Se a mudanca e boa (entrada), ruim (saida) ou neutra: decide a cor, nunca sozinha. */
  readonly tom: "entrada" | "saida" | "neutra";
  /** Texto cinza depois da pilula, ex.: "vs período anterior". */
  readonly complemento?: string;
}

export interface PropsCartaoMetrica {
  readonly rotulo: string;
  /** Centavos inteiros (RNF-05). Ignorado quando ha `valorTexto`. */
  readonly centavos?: number | bigint;
  /**
   * Valor ja formatado pelo nucleo (ex.: "11,25%" de um indicador de mercado), no lugar de
   * `centavos`: mesmo cartao e mesmo tamanho, sem conta aqui.
   */
  readonly valorTexto?: string;
  readonly variacao?: VariacaoMetrica;
  /** Selo ao lado da variacao, ex.: <Selo tom="saida">No vermelho</Selo>. */
  readonly selo?: ReactNode;
  /** Valor negativo pintado como saida (alem do sinal "-"). */
  readonly negativoComoSaida?: boolean;
  readonly carregando?: boolean;
  /** Cor da marca ao lado do rotulo e do traco da sparkline (token CSS). */
  readonly marca?: string;
  /** Serie para a sparkline (ordem cronologica). Sem serie, sem sparkline. */
  readonly tendencia?: readonly number[];
  /** Linha de apoio (ex.: "Aplicado R$ 3 mil · Resgatado R$ 1 mil"). */
  readonly detalhe?: string;
  /** Estado "nao se aplica": mostra "—", esmaece e usa este texto como motivo. */
  readonly naoSeAplica?: string;
  /** Contorno de selecao (o cartao e o foco do filtro ativo). */
  readonly destacado?: boolean;
}

const CLASSE_TOM = {
  entrada: cartao.variacaoEntrada,
  saida: cartao.variacaoSaida,
  neutra: cartao.variacaoNeutra,
} as const;

const DIRECAO_PARA_LEITOR = {
  sobe: "Subiu",
  desce: "Caiu",
  neutro: "Estável",
} as const;

/**
 * Cartao de metrica compacto (altura fixa): rotulo com marca, valor, sparkline opcional e
 * rodape com variacao (icone + texto + palavra para leitor de tela: nunca so cor).
 * So props: recebe centavos e textos prontos; nao faz conta de dinheiro.
 */
export function CartaoMetrica({
  rotulo,
  centavos = 0,
  valorTexto,
  variacao,
  selo,
  negativoComoSaida = true,
  carregando = false,
  marca,
  tendencia,
  detalhe,
  naoSeAplica,
  destacado = false,
}: PropsCartaoMetrica) {
  const naoAplica = naoSeAplica !== undefined;
  const classes = [
    cartao.cartao,
    cartao.metrica,
    naoAplica ? cartao.metricaEsmaecida : "",
    destacado ? cartao.metricaDestacada : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rotuloEl = (
    <p className={cartao.rotulo}>
      {marca === undefined ? null : (
        <span className={cartao.marca} style={{ background: marca }} aria-hidden="true" />
      )}
      {rotulo}
    </p>
  );

  if (carregando) {
    return (
      <div className={classes} aria-busy="true">
        {rotuloEl}
        <Skeleton largura="70%" altura="1.75rem" />
        <Skeleton largura="45%" altura="1rem" />
        <span className="visualmente-oculto">Carregando valor</span>
      </div>
    );
  }

  const negativo =
    valorTexto === undefined &&
    (typeof centavos === "bigint" ? centavos < BigInt(0) : centavos < 0);
  const valorClasse = [cartao.valor, negativo && negativoComoSaida ? cartao.valorSaida : ""]
    .filter(Boolean)
    .join(" ");
  const temRodape =
    naoAplica || variacao !== undefined || selo !== undefined || detalhe !== undefined;

  return (
    <div className={classes}>
      {rotuloEl}
      {naoAplica ? (
        <p className={valorClasse}>
          <span aria-hidden="true">—</span>
          <span className="visualmente-oculto">sem valor</span>
        </p>
      ) : (
        <p className={`${valorClasse} numero`}>{valorTexto ?? formatarCentavos(centavos)}</p>
      )}
      {!naoAplica && tendencia !== undefined && tendencia.length > 0 ? (
        <Sparkline
          className={cartao.tendencia}
          valores={tendencia}
          cor={marca ?? "var(--cor-texto)"}
        />
      ) : null}
      {temRodape ? (
        <div className={cartao.rodape}>
          {naoAplica ? <span>{naoSeAplica}</span> : null}
          {!naoAplica && variacao !== undefined ? (
            <>
              <span className={`${cartao.variacao} ${CLASSE_TOM[variacao.tom]}`}>
                <Icone nome={variacao.direcao} tamanho={14} />
                <span className="visualmente-oculto">
                  {DIRECAO_PARA_LEITOR[variacao.direcao]}:{" "}
                </span>
                <span>{variacao.texto}</span>
              </span>
              {variacao.complemento === undefined ? null : <span>{variacao.complemento}</span>}
            </>
          ) : null}
          {!naoAplica && detalhe !== undefined ? <span>{detalhe}</span> : null}
          {naoAplica ? null : selo}
        </div>
      ) : null}
    </div>
  );
}
