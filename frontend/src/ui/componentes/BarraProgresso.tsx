import estilos from "./BarraProgresso.module.css";

export type TomProgresso = "ok" | "atencao" | "estourou";

const SITUACAO: Record<TomProgresso, string> = {
  ok: "dentro da meta",
  atencao: "atenção",
  estourou: "passou da meta",
};

const TEXTO_TOM: Record<TomProgresso, string> = {
  ok: estilos.textoOk ?? "",
  atencao: estilos.textoAtencao ?? "",
  estourou: estilos.textoEstourou ?? "",
};

export interface PropsBarraProgresso {
  /** Nome da meta, ex.: "Mercado". */
  readonly rotulo: string;
  /** Quanto da meta foi usado (0 = nada, 1 = 100%, 1,3 = estourou 30%). Pronto: sem conta aqui. */
  readonly fracao: number;
  readonly tom: TomProgresso;
  /** Texto do percentual, ex.: "85%". */
  readonly textoPercentual: string;
  /** Rodape esquerdo, ex.: "R$ 450,00 de R$ 600,00". */
  readonly textoEsquerda?: string;
  /** Rodape direito, ex.: "restam R$ 150" ou "R$ 80 acima". */
  readonly textoDireita?: string;
  /** Presente: o item vira botao (filtro) com `aria-pressed`. */
  readonly onAlternar?: () => void;
  readonly pressionado?: boolean;
  /** Esmaecido (outro item esta filtrado). */
  readonly esmaecido?: boolean;
}

/**
 * Barra de progresso de meta com tons ok / atencao / estourou. O tom tem texto proprio
 * ("dentro da meta", "atenção", "passou da meta") no nome acessivel: nunca so cor.
 * Sem `onAlternar` e um `progressbar`; com ele o item inteiro e um botao e a barra fica
 * decorativa (o nome do botao ja diz tudo).
 */
export function BarraProgresso({
  rotulo,
  fracao,
  tom,
  textoPercentual,
  textoEsquerda,
  textoDireita,
  onAlternar,
  pressionado = false,
  esmaecido = false,
}: PropsBarraProgresso) {
  const largura = Math.max(0, Math.min(100, fracao * 100));
  const descricao = `${rotulo}: ${textoPercentual} da meta, ${SITUACAO[tom]}`;
  const classe = [estilos.item, esmaecido ? estilos.esmaecido : ""].filter(Boolean).join(" ");

  const interior = (
    <>
      <span className={estilos.topo}>
        <span>{rotulo}</span>
        <span className={`${estilos.percentual} ${TEXTO_TOM[tom]} numero`}>{textoPercentual}</span>
      </span>
      {onAlternar === undefined ? (
        <span
          className={estilos.trilho}
          role="progressbar"
          aria-label={rotulo}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(largura)}
          aria-valuetext={`${textoPercentual} da meta, ${SITUACAO[tom]}`}
        >
          <span
            className={`${estilos.preenchimento} ${estilos[tom]}`}
            style={{ width: `${largura}%` }}
          />
        </span>
      ) : (
        <span className={estilos.trilho} aria-hidden="true">
          <span
            className={`${estilos.preenchimento} ${estilos[tom]}`}
            style={{ width: `${largura}%` }}
          />
        </span>
      )}
      <span className={estilos.base}>
        <span className="numero">{textoEsquerda}</span>
        <span className={TEXTO_TOM[tom]}>{textoDireita}</span>
      </span>
    </>
  );

  if (onAlternar === undefined) {
    return <div className={classe}>{interior}</div>;
  }
  const detalhes = [textoEsquerda, textoDireita].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      className={classe}
      aria-pressed={pressionado}
      aria-label={detalhes === "" ? descricao : `${descricao}, ${detalhes}`}
      onClick={onAlternar}
    >
      {interior}
    </button>
  );
}
