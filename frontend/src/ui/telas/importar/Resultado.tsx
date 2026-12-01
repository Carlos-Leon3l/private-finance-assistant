import { useEffect, useRef } from "react";
import { Link } from "react-router";
import type { ResumoImportacao } from "../../../nucleo";
import { linhasResumo, quantidade, textoResultado } from "../../../nucleo/dominio/importacao";
import { Cartao } from "../../componentes/Cartao";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { Selo } from "../../componentes/Selo";
import estilos from "./Importar.module.css";

export interface PropsResultado {
  readonly resumo: ResumoImportacao;
}

/** Resumo do envio (`ResumoImportacaoDto`). Ao aparecer, o foco vai para o titulo. */
export function Resultado({ resumo }: PropsResultado) {
  const titulo = useRef<HTMLParagraphElement>(null);
  const texto = textoResultado(resumo);
  const transicao = transicaoDePaginaDisponivel();

  useEffect(() => {
    titulo.current?.focus();
  }, []);

  return (
    <Cartao
      titulo="Resultado"
      extra={
        texto.tom === "alerta" ? (
          <Selo tom="alerta">Repetido</Selo>
        ) : (
          <Selo tom="entrada" icone="check">
            Importado
          </Selo>
        )
      }
    >
      <div>
        <p ref={titulo} tabIndex={-1} className={`${estilos.tituloFoco} ${estilos.contagemValor}`}>
          {texto.titulo}
        </p>
        <p className={estilos.nota}>{texto.descricao}</p>
      </div>

      {resumo.ja_importado ? null : (
        <dl className={estilos.contagens}>
          {linhasResumo(resumo).map((l) => (
            <div key={l.chave} className={estilos.contagem}>
              <dt className={estilos.contagemRotulo}>{l.rotulo}</dt>
              <dd className={`${estilos.contagemValor} numero`}>
                {l.valor.toLocaleString("pt-BR")}
              </dd>
              <dd className={estilos.contagemExplica}>{l.explicacao}</dd>
            </div>
          ))}
        </dl>
      )}

      {!resumo.ja_importado && resumo.possiveis_duplicatas > 0 ? (
        <p className={estilos.nota}>
          {quantidade(
            resumo.possiveis_duplicatas,
            "transação parece repetida",
            "transações parecem repetidas",
          )}
          : confira em Transações.
        </p>
      ) : null}

      <div className={estilos.links}>
        <Link to="/transacoes" viewTransition={transicao} className={estilos.link}>
          Ver transações
        </Link>
        <Link to="/" viewTransition={transicao} className={estilos.link}>
          Ver painel
        </Link>
      </div>
    </Cartao>
  );
}
