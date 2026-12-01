import { ehErroApi } from "../../../nucleo";

/** Mensagem segura para exibir (a do `ErroApi` nunca contem payload). */
export function mensagemDeErro(erro: unknown): string {
  return ehErroApi(erro)
    ? erro.mensagem
    : "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.";
}
