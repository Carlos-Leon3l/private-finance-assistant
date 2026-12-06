/**
 * Codigo de uso unico (convite ou redefinicao) mostrado UMA vez, logo depois de gerado.
 *
 * - O codigo e o link vivem so nas props (estado da tela): nada vai para o armazenamento do
 *   navegador, e "Pronto" os descarta.
 * - O link leva o codigo no fragmento (`#`), que o navegador nao envia ao servidor.
 * - Copiar usa a area de transferencia quando o navegador deixa (contexto seguro); senao,
 *   o link fica num campo so de leitura, ja selecionavel, para copiar a mao.
 */
import { useEffect, useId, useRef, useState } from "react";
import { formatarInstante } from "../../../nucleo/mercado";
import { Botao } from "../../componentes/Botao";
import { Icone } from "../../componentes/Icone";
import estilos from "./Pessoas.module.css";

export interface PropsCodigoUmaVez {
  readonly titulo: string;
  /** Para quem e/como usar, em uma frase. */
  readonly instrucao: string;
  readonly codigo: string;
  readonly link: string;
  readonly expiraEm: string;
  readonly onConcluir: () => void;
}

type Copiado = "codigo" | "link" | "falhou" | null;

async function copiar(texto: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || navigator.clipboard === undefined) {
      return false;
    }
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

const RETORNO: Record<Exclude<Copiado, null>, string> = {
  codigo: "Código copiado.",
  link: "Link copiado.",
  falhou: "Não consegui copiar. Selecione o link no campo acima e copie manualmente.",
};

export function CodigoUmaVez({
  titulo,
  instrucao,
  codigo,
  link,
  expiraEm,
  onConcluir,
}: PropsCodigoUmaVez) {
  const idTitulo = useId();
  const idLink = useId();
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const [copiado, setCopiado] = useState<Copiado>(null);

  // Ao aparecer, o foco vai para o titulo: o leitor de tela anuncia o painel inteiro.
  useEffect(() => {
    tituloRef.current?.focus();
  }, []);

  const aoCopiar = async (o: "codigo" | "link") => {
    const ok = await copiar(o === "codigo" ? codigo : link);
    setCopiado(ok ? o : "falhou");
    if (!ok) {
      linkRef.current?.focus();
      linkRef.current?.select();
    }
  };

  return (
    <section className={estilos.umaVez} aria-labelledby={idTitulo}>
      <h3 id={idTitulo} ref={tituloRef} tabIndex={-1} className={estilos.tituloUmaVez}>
        {titulo}
      </h3>
      <p className={estilos.avisoUmaVez}>
        <Icone nome="alerta" tamanho={18} />
        <span>
          <strong>Copie agora:</strong> este código não será mostrado de novo. {instrucao}
        </span>
      </p>
      <p className={estilos.rotuloCodigo}>Código</p>
      <p className={estilos.codigoGrande} translate="no">
        {codigo}
      </p>
      <div className={estilos.campoLink}>
        <label htmlFor={idLink} className={estilos.rotuloCodigo}>
          Link
        </label>
        <input
          ref={linkRef}
          id={idLink}
          className={estilos.inputLink}
          type="text"
          readOnly
          value={link}
          spellCheck={false}
          autoComplete="off"
          onFocus={(e) => e.currentTarget.select()}
        />
      </div>
      <p className={estilos.validade}>
        Vale até {formatarInstante(expiraEm)}. Funciona uma vez só.
      </p>
      <div className={estilos.acoesUmaVez}>
        <Botao
          variante="primario"
          icone={<Icone nome="copiar" tamanho={18} />}
          onClick={() => void aoCopiar("link")}
        >
          Copiar link
        </Botao>
        <Botao
          variante="secundario"
          icone={<Icone nome="copiar" tamanho={18} />}
          onClick={() => void aoCopiar("codigo")}
        >
          Copiar código
        </Botao>
        <Botao variante="fantasma" onClick={onConcluir}>
          Pronto, já copiei
        </Botao>
      </div>
      <p role="status" className={estilos.retornoCopia}>
        {copiado === null ? "" : RETORNO[copiado]}
      </p>
    </section>
  );
}
