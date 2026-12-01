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
