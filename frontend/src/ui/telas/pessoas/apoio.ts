/** Apoio da tela Pessoas: texto dos erros da API (o `detail` do servidor nunca aparece). */
import { ehErroApi } from "../../../nucleo";
import { mensagemDoCodigoPessoas } from "../../../nucleo/pessoas";

const TEXTO_SEM_CONEXAO = "Você está sem conexão. Quando a rede voltar, tente de novo.";

export function mensagemDeErro(erro: unknown, offline: boolean): string {
  if (offline) {
    return TEXTO_SEM_CONEXAO;
  }
  if (ehErroApi(erro)) {
    return mensagemDoCodigoPessoas(erro.codigo) ?? erro.mensagem;
  }
  return "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.";
}

/** A pessoa deixou de administrar enquanto a tela estava aberta (403 `so_admin`). */
export function ehSoAdmin(erro: unknown): boolean {
  return ehErroApi(erro) && erro.status === 403;
}
