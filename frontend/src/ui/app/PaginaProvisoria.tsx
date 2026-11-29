import { EstadoVazio } from "../componentes/Estados";
import estilos from "./PaginaProvisoria.module.css";

export interface PropsPaginaProvisoria {
  readonly titulo: string;
  readonly resumo: string;
  readonly emBreve: string;
}

/** Conteudo minimo das telas ate as tarefas #14 a #17 substituirem cada uma. */
export function PaginaProvisoria({ titulo, resumo, emBreve }: PropsPaginaProvisoria) {
  return (
    <div className={estilos.pagina}>
      <header className={estilos.cabecalho}>
        <h1>{titulo}</h1>
        <p className={estilos.resumo}>{resumo}</p>
      </header>
      <EstadoVazio titulo="Em construção" descricao={emBreve} />
    </div>
  );
}
