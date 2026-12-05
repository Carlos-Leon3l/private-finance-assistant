/** Cartoes dos indicadores do BCB: o mesmo CartaoMetrica (e tamanho) do Painel. */
import type { IndicadorMercado } from "../../../nucleo/api/endpoints";
import { formatarDataMercado, formatarTaxaE4 } from "../../../nucleo/mercado";
import { CartaoMetrica } from "../../componentes/CartaoMetrica";
import { Selo } from "../../componentes/Selo";
import estilosPainel from "../painel/Painel.module.css";
import { valorDoIndicador } from "./apoio";

function detalhe(ind: IndicadorMercado): string | undefined {
  const partes: string[] = [];
  if (ind.acumulado_12m_e4 !== null) {
    partes.push(`12 meses: ${formatarTaxaE4(ind.acumulado_12m_e4)}`);
  }
  if (ind.estado === "ok" && ind.data_referencia !== null) {
    const data = formatarDataMercado(ind.data_referencia);
    partes.push(ind.periodicidade === "mensal" ? `Mês ${data.slice(3)}` : `Ref. ${data}`);
  }
  return partes.length === 0 ? undefined : partes.join(" · ");
}

function rotulo(ind: IndicadorMercado): string {
  if (ind.grandeza === "taxa") {
    return ind.periodicidade === "mensal" ? `${ind.nome} (no mês)` : `${ind.nome} (ao ano)`;
  }
  return ind.nome;
}

export function BlocoIndicadores({
  indicadores,
}: {
  readonly indicadores: readonly IndicadorMercado[];
}) {
  if (indicadores.length === 0) {
    return null;
  }
  return (
    <section className={estilosPainel.bloco} aria-label="Indicadores">
      <div className={estilosPainel.metricas}>
        {indicadores.map((ind) => {
          if (ind.estado === "sem_dados") {
            return (
              <CartaoMetrica
                key={ind.codigo}
                rotulo={rotulo(ind)}
                naoSeAplica="Sem dados ainda: use Atualizar agora"
              />
            );
          }
          const texto = detalhe(ind);
          return (
            <CartaoMetrica
              key={ind.codigo}
              rotulo={rotulo(ind)}
              valorTexto={valorDoIndicador(ind)}
              {...(texto === undefined ? {} : { detalhe: texto })}
              {...(ind.estado === "desatualizado"
                ? {
                    selo: (
                      <Selo tom="alerta">
                        Desatualizado · {formatarDataMercado(ind.data_referencia)}
                      </Selo>
                    ),
                  }
                : {})}
            />
          );
        })}
      </div>
    </section>
  );
}
