import { useRef, useState } from "react";
import type { ResumoImportacao } from "../../../nucleo";
import { type ControleEnvio, Envio } from "./Envio";
import { Fila } from "./Fila";
import { Historico } from "./Historico";
import estilos from "./Importar.module.css";
import { Resultado } from "./Resultado";

interface ResultadoDaVisita {
  /** Muda a cada envio: remonta o cartao e o foco vai ao titulo do novo resultado. */
  readonly vez: number;
  readonly resumo: ResumoImportacao;
  readonly enviadoEm: number;
}

/**
 * Importar (RF-05): enviar extrato `.ofx`/`.csv`, ver o resumo, acompanhar a classificacao
 * e desfazer importacoes. O resultado vive so em memoria (nada de nome ou conteudo do
 * arquivo em storage).
 */
export default function Importar() {
  const envio = useRef<ControleEnvio>(null);
  const [resultado, setResultado] = useState<ResultadoDaVisita | null>(null);

  return (
    <div className={estilos.pagina}>
      <header className={estilos.cabecalho}>
        <h1>Importar</h1>
        <p className={estilos.resumoTela}>
          Envie o extrato do banco e acompanhe a classificação das transações.
        </p>
      </header>

      <div className={estilos.colunas}>
        <div className={estilos.pilha}>
          <Envio
            ref={envio}
            onImportado={(resumo, enviadoEm) =>
              setResultado((r) => ({ vez: (r?.vez ?? 0) + 1, resumo, enviadoEm }))
            }
          />
          {resultado === null ? null : <Resultado key={resultado.vez} resumo={resultado.resumo} />}
        </div>
        <div className={estilos.pilha}>
          <Fila
            enfileiradas={
              resultado === null || resultado.resumo.ja_importado
                ? undefined
                : resultado.resumo.enfileiradas
            }
            enviadoEm={resultado?.enviadoEm}
          />
          <Historico onEscolherArquivo={() => envio.current?.escolherArquivo()} />
        </div>
      </div>
    </div>
  );
}
