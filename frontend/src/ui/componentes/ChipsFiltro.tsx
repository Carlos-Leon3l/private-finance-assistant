import estilos from "./ChipsFiltro.module.css";
import { Icone } from "./Icone";

export interface ChipFiltro {
  readonly chave: string;
  /** Tipo do filtro, ex.: "Categoria". */
  readonly rotulo: string;
  /** Valor, ex.: "Mercado". */
  readonly valor: string;
}

export interface PropsChipsFiltro {
  readonly chips: readonly ChipFiltro[];
  readonly onRemover: (chave: string) => void;
  readonly onLimpar: () => void;
  /** Padrao: "Filtrando por". */
  readonly titulo?: string;
}

/**
 * "Filtrando por" + um chip por filtro ativo, cada um com botao de remover (nome acessivel
 * com tipo e valor) e "Limpar filtros". Sem filtros, nao ocupa espaco (devolve null);
 * quem usa anuncia a mudanca numa regiao viva.
 */
export function ChipsFiltro({
  chips,
  onRemover,
  onLimpar,
  titulo = "Filtrando por",
}: PropsChipsFiltro) {
  if (chips.length === 0) {
    return null;
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: grupo de botoes (nao e um conjunto de campos de formulario).
    <div className={estilos.chips} role="group" aria-label="Filtros ativos">
      <span className={estilos.rotulo}>{titulo}</span>
      {chips.map((chip) => (
        <span key={chip.chave} className={estilos.chip}>
          <span>
            {chip.rotulo}: <strong>{chip.valor}</strong>
          </span>
          <button
            type="button"
            className={estilos.remover}
            aria-label={`Remover filtro de ${chip.rotulo.toLowerCase()}: ${chip.valor}`}
            onClick={() => onRemover(chip.chave)}
          >
            <Icone nome="fechar" tamanho={14} />
          </button>
        </span>
      ))}
      <button type="button" className={estilos.limpar} onClick={onLimpar}>
        Limpar filtros
      </button>
    </div>
  );
}
