/**
 * Regras de acesso (Fase 3a, RF-04/RF-07/RF-12), TypeScript puro.
 *
 * Espelho de `backend/src/assistente/dominio/acesso.py`: login, nome, senha e codigo de
 * convite/redefinicao. A paridade e conferida contra a mesma tabela do backend
 * (`backend/tests/fixtures/acesso/casos_validacao.json`). O servidor continua sendo a
 * autoridade: aqui e so para avisar antes de enviar.
 *
 * Tambem: validacao do destino `?volta=` (so caminho interno) e mensagens dos codigos de
 * erro de acesso. Nada aqui guarda senha, codigo ou token.
 */

import { ehErroApi } from "./api/cliente";

export const SENHA_MIN = 10;
export const SENHA_MAX = 128;
export const NOME_MIN = 1;
export const NOME_MAX = 60;
export const TAMANHO_CODIGO = 12;
/** Base32 Crockford: sem I, L, O e U. */
export const ALFABETO_CODIGO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export type CodigoErroAcesso =
  | "login_invalido"
  | "nome_invalido"
  | "senha_curta"
  | "senha_longa"
  | "senha_igual_login"
  | "codigo_invalido";

export type Validacao =
  | { readonly ok: true; readonly valor: string }
  | { readonly ok: false; readonly erro: CodigoErroAcesso };

// Os mesmos caracteres de `str.isspace()` do Python (o backend usa `strip()`).
const ESPACOS_PY =
  "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PONTAS = new RegExp(`^[${ESPACOS_PY}]+|[${ESPACOS_PY}]+$`, "g");
const SEPARADORES_CODIGO = new RegExp(`[${ESPACOS_PY}-]+`, "g");
const LOGIN = /^[a-z0-9._-]{3,32}$/;
const CONTROLE_OU_FORMATO = /[\p{Cc}\p{Cf}]/u;

function aparar(texto: string): string {
  return texto.replace(PONTAS, "");
}

/** Tamanho em code points (como `len()` do Python), nao em unidades UTF-16. */
export function tamanhoEmCodePoints(texto: string): number {
  return [...texto].length;
}

/** Aproxima o `str.casefold()` do Python (ex.: "ß" vira "ss"). */
function dobrar(texto: string): string {
  return texto.toUpperCase().toLowerCase();
}

const ok = (valor: string): Validacao => ({ ok: true, valor });
const falha = (erro: CodigoErroAcesso): Validacao => ({ ok: false, erro });

export function normalizarLogin(texto: string): string {
  return aparar(texto).toLowerCase();
}

/** Login: `^[a-z0-9._-]{3,32}$` depois de aparar e passar para minusculas. */
export function validarLogin(texto: unknown): Validacao {
  if (typeof texto !== "string") {
    return falha("login_invalido");
  }
  const login = normalizarLogin(texto);
  return LOGIN.test(login) ? ok(login) : falha("login_invalido");
}

/** Nome: NFC, sem espacos nas pontas, de 1 a 60 code points, sem caracteres de controle. */
export function validarNome(texto: unknown): Validacao {
  if (typeof texto !== "string") {
    return falha("nome_invalido");
  }
  const nome = aparar(texto.normalize("NFC"));
  const tamanho = tamanhoEmCodePoints(nome);
  if (tamanho < NOME_MIN || tamanho > NOME_MAX || CONTROLE_OU_FORMATO.test(nome)) {
    return falha("nome_invalido");
  }
  return ok(nome);
}

/**
 * Senha: NFC, de 10 a 128 code points, diferente do login (sem diferenciar maiusculas).
 * Sem exigencia de composicao; espacos contam.
 */
export function validarSenha(senha: unknown, login: string): Validacao {
  if (typeof senha !== "string") {
    return falha("senha_curta");
  }
  const normalizada = senha.normalize("NFC");
  const tamanho = tamanhoEmCodePoints(normalizada);
  if (tamanho < SENHA_MIN) {
    return falha("senha_curta");
  }
  if (tamanho > SENHA_MAX) {
    return falha("senha_longa");
  }
  if (login !== "" && dobrar(normalizada) === dobrar(normalizarLogin(login))) {
    return falha("senha_igual_login");
  }
  return ok(normalizada);
}

const TROCAS_CODIGO: Readonly<Record<string, string>> = { I: "1", L: "1", O: "0" };

/** Codigo de convite/redefinicao: 12 caracteres Crockford (aceita hifens, espacos, I/L/O). */
export function validarCodigo(texto: unknown): Validacao {
  if (typeof texto !== "string" || tamanhoEmCodePoints(texto) > 64) {
    return falha("codigo_invalido");
  }
  const codigo = texto
    .replace(SEPARADORES_CODIGO, "")
    .toUpperCase()
    .replace(/[ILO]/g, (c) => TROCAS_CODIGO[c] ?? c);
  if (codigo.length !== TAMANHO_CODIGO || [...codigo].some((c) => !ALFABETO_CODIGO.includes(c))) {
    return falha("codigo_invalido");
  }
  return ok(codigo);
}

/** Exibe como `XXXX-XXXX-XXXX`; `null` se o codigo for invalido. */
export function formatarCodigo(texto: string): string | null {
  const v = validarCodigo(texto);
  if (!v.ok) {
    return null;
  }
  return `${v.valor.slice(0, 4)}-${v.valor.slice(4, 8)}-${v.valor.slice(8, 12)}`;
}

/**
 * Le o codigo do `#fragmento` do link (`/convite#XXXX-XXXX-XXXX`). Devolve o codigo
 * formatado ou `null` (ausente ou invalido). O fragmento nunca vai ao servidor.
 */
export function codigoDoFragmento(hash: string): string | null {
  let bruto = hash.startsWith("#") ? hash.slice(1) : hash;
  if (bruto === "" || bruto.length > 200) {
    return null;
  }
  try {
    bruto = decodeURIComponent(bruto);
  } catch {
    return null;
  }
  return formatarCodigo(bruto);
}

// ------------------------------------------------------------------ destino seguro

/** Telas publicas: voltar para elas depois de entrar nao faz sentido (e daria laco). */
export const ROTAS_PUBLICAS: readonly string[] = [
  "/entrar",
  "/primeiro-acesso",
  "/convite",
  "/redefinir",
];

const TAMANHO_MAX_VOLTA = 2048;

/**
 * Destino depois de entrar (`?volta=`). So caminho interno: comeca com "/" e nao com "//";
 * sem barra invertida, espaco ou caractere de controle (o navegador descarta alguns e
 * `/\t/evil.com` viraria `//evil.com`). Qualquer outra coisa vira "/".
 */
export function voltaSegura(valor: unknown): string {
  if (typeof valor !== "string" || valor.length === 0 || valor.length > TAMANHO_MAX_VOLTA) {
    return "/";
  }
  if (!valor.startsWith("/") || valor.startsWith("//")) {
    return "/";
  }
  for (const c of valor) {
    const ponto = c.codePointAt(0) ?? 0;
    if (c === "\\" || ponto <= 0x20 || ponto === 0x7f || /\s/u.test(c)) {
      return "/";
    }
  }
  const caminho = valor.split(/[?#]/, 1)[0] ?? "/";
  if (ROTAS_PUBLICAS.includes(caminho.replace(/\/+$/, "").toLowerCase())) {
    return "/";
  }
  return valor;
}

/** Caminho da tela Entrar levando o destino atual (ja validado). */
export function caminhoEntrar(destino?: string): string {
  const volta = destino === undefined ? "/" : voltaSegura(destino);
  return volta === "/" ? "/entrar" : `/entrar?volta=${encodeURIComponent(volta)}`;
}

/** Host de loopback: o unico lugar onde o primeiro acesso e aceito. */
export function ehEnderecoLocal(hostname: string): boolean {
  return ["127.0.0.1", "localhost", "[::1]", "::1"].includes(hostname.toLowerCase());
}

// ------------------------------------------------------------------ erros e sessao

/**
 * A sessao acabou (cookie ausente, expirado ou revogado): qualquer 401 que nao seja a
 * falha do proprio formulario de login.
 */
export function ehSessaoPerdida(erro: unknown): boolean {
  return ehErroApi(erro) && erro.status === 401 && erro.codigo !== "credenciais_invalidas";
}

export type CampoAcesso = "login" | "nome" | "senha" | "confirmacao" | "codigo" | "senha_atual";

export const MENSAGENS_CAMPO = {
  login_invalido:
    "Use de 3 a 32 caracteres: letras sem acento, números, ponto, hífen ou sublinhado.",
  login_em_uso: "Esse usuário já existe. Escolha outro.",
  nome_invalido: "Escreva um nome de 1 a 60 caracteres.",
  senha_curta: `A senha precisa de pelo menos ${SENHA_MIN} caracteres.`,
  senha_longa: `A senha pode ter no máximo ${SENHA_MAX} caracteres.`,
  senha_igual_login: "A senha não pode ser igual ao usuário.",
  senha_atual_incorreta: "A senha atual não confere.",
  confirmacao_diferente: "As duas senhas não são iguais. Digite de novo.",
  codigo_invalido: "Código inválido ou expirado. Peça um novo a quem administra o assistente.",
  obrigatorio: "Preencha este campo.",
} as const satisfies Readonly<Record<string, string>>;

/** Mensagem de campo para um codigo da API (`undefined` se nao for erro de campo). */
export function mensagemDeCampo(codigo: string): string | undefined {
  return (MENSAGENS_CAMPO as Readonly<Record<string, string>>)[codigo];
}

const CAMPO_DO_CODIGO: Readonly<Record<string, CampoAcesso>> = {
  login_invalido: "login",
  login_em_uso: "login",
  nome_invalido: "nome",
  senha_curta: "senha",
  senha_longa: "senha",
  senha_igual_login: "senha",
  senha_atual_incorreta: "senha_atual",
  codigo_invalido: "codigo",
};

/** Em qual campo mostrar um erro devolvido pela API (`undefined` = erro geral). */
export function campoDoErro(codigo: string): CampoAcesso | undefined {
  return CAMPO_DO_CODIGO[codigo];
}

export type ErrosCampos = Partial<Record<CampoAcesso, string>>;

export interface DadosCadastro {
  readonly login?: string;
  readonly nome?: string;
  readonly senha: string;
  readonly confirmacao: string;
  readonly codigo?: string;
}

/**
 * Valida um formulario de cadastro/nova senha antes de enviar. So os campos presentes
 * sao conferidos. Devolve as mensagens por campo (vazio = pode enviar).
 */
export function validarCadastro(dados: DadosCadastro): ErrosCampos {
  const erros: ErrosCampos = {};
  if (dados.codigo !== undefined) {
    const c = validarCodigo(dados.codigo);
    if (!c.ok) {
      erros.codigo = MENSAGENS_CAMPO.codigo_invalido;
    }
  }
  if (dados.nome !== undefined) {
    const n = validarNome(dados.nome);
    if (!n.ok) {
      erros.nome = MENSAGENS_CAMPO[n.erro];
    }
  }
  if (dados.login !== undefined) {
    const l = validarLogin(dados.login);
    if (!l.ok) {
      erros.login = MENSAGENS_CAMPO[l.erro];
    }
  }
  const s = validarSenha(dados.senha, dados.login ?? "");
  if (!s.ok) {
    erros.senha = MENSAGENS_CAMPO[s.erro];
  } else if (dados.confirmacao !== dados.senha) {
    erros.confirmacao = MENSAGENS_CAMPO.confirmacao_diferente;
  }
  return erros;
}

/** "45 s", "1 min 05 s", "15 min" (contagem regressiva do 429). */
export function formatarEspera(segundos: number): string {
  const s = Math.max(0, Math.ceil(segundos));
  if (s < 60) {
    return `${s} s`;
  }
  const min = Math.floor(s / 60);
  const resto = s % 60;
  return resto === 0 ? `${min} min` : `${min} min ${String(resto).padStart(2, "0")} s`;
}
