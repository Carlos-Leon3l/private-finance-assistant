import { useRouteError } from "react-router";
import { Botao } from "../componentes/Botao";
import { Icone } from "../componentes/Icone";
import estilos from "./ErroDaApp.module.css";

const FALHA_DE_CHUNK =
  /dynamically imported module|importing a module script failed|failed to fetch dynamically|loading (css )?chunk|unable to preload css/i;

/** Falha ao baixar um pedaco do site (ex.: o site foi atualizado com a aba aberta). */
export function ehFalhaDeCarregamento(erro: unknown): boolean {
  if (!(erro instanceof Error)) {
    return false;
  }
  return erro.name === "ChunkLoadError" || FALHA_DE_CHUNK.test(erro.message);
}

function recarregar() {
  window.location.reload();
}

/**
 * Pagina de erro da rota raiz (errorElement): qualquer erro de render ou de carregamento de
 * tela cai aqui, em portugues, em vez da pagina padrao do React Router. Nada tecnico na tela.
 */
export function ErroDaApp() {
  const erro = useRouteError();
  const carregamento = ehFalhaDeCarregamento(erro);
  return (
    <main className={estilos.pagina}>
      <div className={estilos.caixa} role="alert">
        <span className={estilos.icone}>
          <Icone nome="alerta" tamanho={28} />
        </span>
        <h1 className={estilos.titulo}>
          {carregamento ? "Não consegui abrir esta tela" : "Algo deu errado nesta tela"}
        </h1>
        <p className={estilos.texto}>
          {carregamento
            ? "Parte do site não carregou, talvez porque ele foi atualizado. Recarregar a página costuma resolver."
            : "Seus registros não foram alterados. Recarregue a página ou volte ao painel."}
        </p>
        <div className={estilos.acoes}>
          <Botao onClick={recarregar} icone={<Icone nome="repetir" tamanho={18} />}>
            Recarregar a página
          </Botao>
          <a className={estilos.link} href="/">
            Voltar ao painel
          </a>
        </div>
      </div>
    </main>
  );
}
