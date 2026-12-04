import { ehErroApi } from "../../../nucleo";

/** Texto do erro de um bloco: a mensagem segura do cliente (nunca o payload da API). */
export function mensagemDeErro(erro: unknown, offline: boolean): string {
  if (offline) {
    return "Você está sem conexão. Quando a rede voltar, tente de novo.";
  }
  if (ehErroApi(erro)) {
    return erro.mensagem;
  }
  return "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.";
}

/** Anuncio (leitor de tela) ao mudar os filtros: "Filtrando por Restaurantes · outubro de 2026". */
export function anuncioDeFiltros(partes: readonly string[]): string {
  return partes.length === 0 ? "Filtros removidos" : `Filtrando por ${partes.join(" · ")}`;
}
