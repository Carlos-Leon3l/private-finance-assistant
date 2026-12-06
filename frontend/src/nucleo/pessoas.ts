/**
 * Regras de exibicao da tela Pessoas (Fase 3a, RF-07/RF-08), TypeScript puro.
 *
 * So escolhe textos: quem decide o que pode e o servidor (membro recebe 403 `so_admin`,
 * deixar a casa sem admin recebe 409 `ultimo_admin`). Nenhum codigo de convite ou de
 * redefinicao passa por aqui: ele so vive no estado da tela que o recebeu.
 */
import type { Pessoa } from "./api/endpoints";
import { formatarDataMercado } from "./mercado";

export const ROTULO_PAPEL: Readonly<Record<Pessoa["papel"], string>> = {
  admin: "Administra",
  membro: "Membro",
};

export const ROTULO_ESTADO: Readonly<Record<Pessoa["estado"], string>> = {
  ativo: "Ativa",
  desativado: "Desativada",
  pendente: "Pendente",
};

/** Nome para mostrar: o nome, se houver; senao o login. */
export function nomeDaPessoa(pessoa: Pick<Pessoa, "nome" | "login">): string {
  const nome = typeof pessoa.nome === "string" ? pessoa.nome.trim() : "";
  return nome === "" ? pessoa.login : nome;
}

/** "Último acesso em 04/12/2026" ou "Ainda não entrou". */
export function descreverUltimoAcesso(dia: string | null | undefined): string {
  if (typeof dia !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) {
    return "Ainda não entrou";
  }
  return `Último acesso em ${formatarDataMercado(dia)}`;
}

/**
 * Ordem da lista: quem esta ativo primeiro, depois admins, depois por nome (pt-BR).
 * Nao altera o array recebido.
 */
export function ordenarPessoas(pessoas: readonly Pessoa[]): Pessoa[] {
  const pesoEstado = (p: Pessoa) => (p.estado === "desativado" ? 1 : 0);
  return [...pessoas].sort(
    (a, b) =>
      pesoEstado(a) - pesoEstado(b) ||
      Number(b.papel === "admin") - Number(a.papel === "admin") ||
      nomeDaPessoa(a).localeCompare(nomeDaPessoa(b), "pt-BR", { sensitivity: "base" }) ||
      a.id - b.id,
  );
}

/** Codigos RFC 7807 de pessoas e convites -> texto amigavel (o `detail` nunca aparece). */
const MENSAGENS_PESSOAS: Readonly<Record<string, string>> = {
  ultimo_admin:
    "A casa precisa de pelo menos uma pessoa que administre o assistente. Torne outra pessoa administradora antes de rebaixar ou desativar esta.",
  so_admin: "Só quem administra o assistente pode convidar e gerenciar pessoas.",
  nao_encontrado: "Essa pessoa ou esse convite não existe mais. A lista foi atualizada.",
  validacao: "O pedido não foi aceito. Atualize a página e tente de novo.",
};

/** Mensagem amigavel por codigo; `undefined` = use a mensagem padrao do cliente. */
export function mensagemDoCodigoPessoas(codigo: string): string | undefined {
  return MENSAGENS_PESSOAS[codigo];
}
