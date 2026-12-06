/**
 * Cliente HTTP da API local (`/api/v1`), independente de framework.
 *
 * - Respostas RFC 7807 (`application/problem+json`) viram `ErroApi` com mensagem em
 *   portugues escolhida AQUI, por codigo/status. O `detail` do servidor e qualquer corpo
 *   (enviado ou recebido) nunca entram na mensagem (RNF-01).
 * - Este modulo nao escreve no console.
 * - Config (base da API, timeout) chega por parametro: quem liga tudo e `main.tsx`.
 */

export const BASE_API_PADRAO = "/api/v1";
export const TIMEOUT_PADRAO_MS = 15_000;

const MEDIA_TYPE_PROBLEMA = "application/problem+json";
const PREFIXO_TIPO = "urn:assistente:problema:";
const PADRAO_CODIGO = /^[a-z0-9_]{1,64}$/;
const PADRAO_COLUNA = /^[\p{L}\p{N} _.-]{1,40}$/u;
const STATUS_TRANSITORIOS: ReadonlySet<number> = new Set([408, 429]);

/** Codigos gerados pelo proprio cliente (sem resposta HTTP valida). */
export type CodigoErroLocal = "rede" | "offline" | "timeout" | "cancelado" | "resposta_invalida";

export interface DadosErroApi {
  /** Status HTTP; `0` quando nao houve resposta (rede, offline, timeout, cancelado). */
  readonly status: number;
  /** Codigo estavel (`type` do problema sem o prefixo, ou um `CodigoErroLocal`). */
  readonly codigo: string;
  /** Mensagem em portugues, segura para exibir (nunca contem payload). */
  readonly mensagem: string;
  readonly linha?: number;
  readonly coluna?: string;
  /** 429: segundos ate poder tentar de novo (cabecalho `Retry-After`). */
  readonly esperaSegundos?: number;
}

export class ErroApi extends Error implements DadosErroApi {
  override readonly name = "ErroApi";
  readonly status: number;
  readonly codigo: string;
  readonly mensagem: string;
  readonly linha?: number;
  readonly coluna?: string;
  readonly esperaSegundos?: number;

  constructor(dados: DadosErroApi) {
    super(dados.mensagem);
    this.status = dados.status;
    this.codigo = dados.codigo;
    this.mensagem = dados.mensagem;
    if (dados.linha !== undefined) {
      this.linha = dados.linha;
    }
    if (dados.coluna !== undefined) {
      this.coluna = dados.coluna;
    }
    if (dados.esperaSegundos !== undefined) {
      this.esperaSegundos = dados.esperaSegundos;
    }
  }

  /**
   * Erro de cliente (4xx) definitivo: repetir a mesma requisicao nao adianta.
   * 408 (timeout do servidor) e 429 (limite de taxa) sao transitorios e ficam de fora.
   */
  get ehErroDoCliente(): boolean {
    return this.status >= 400 && this.status < 500 && !STATUS_TRANSITORIOS.has(this.status);
  }
}

export function ehErroApi(erro: unknown): erro is ErroApi {
  return erro instanceof ErroApi;
}

// ---------------------------------------------------------------- mensagens

const MENSAGENS_LOCAIS: Record<CodigoErroLocal, string> = {
  rede: "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.",
  offline: "Você está sem conexão. Verifique a rede e tente de novo.",
  timeout: "O assistente demorou demais para responder. Tente de novo.",
  cancelado: "A operação foi cancelada.",
  resposta_invalida: "O assistente respondeu algo inesperado. Tente de novo.",
};

const MENSAGENS_POR_CODIGO: Readonly<Record<string, string>> = {
  origem_invalida:
    "O site só funciona aberto pelo endereço 127.0.0.1 no próprio computador ou pelo endereço .ts.net do Tailscale. Abra por um deles.",
  host_invalido:
    "Endereço do site não permitido. Abra pelo endereço 127.0.0.1 no próprio computador ou pelo endereço .ts.net do Tailscale.",
  validacao: "Alguns campos enviados estão inválidos. Confira e tente de novo.",
  extrato_invalido: "O extrato não pôde ser lido: o arquivo tem um erro.",
  formato_nao_suportado: "Esse formato de extrato ainda não é suportado.",
  importacao_invalida: "Não foi possível importar esse extrato.",
  perfil_invalido: "O perfil de leitura escolhido é inválido.",
  categoria_protegida: "Essa categoria é protegida e não pode ser alterada.",
  categoria_em_uso: "Essa categoria ainda está em uso por transações.",
  nao_encontrado: "O item não foi encontrado. Ele pode ter sido removido.",
  rota_inexistente: "Recurso não encontrado no assistente.",
  // Acesso (Fase 3a). Nenhuma mensagem repete o que foi digitado.
  nao_autenticado: "Sua sessão terminou. Entre de novo.",
  sessao_expirada: "Sua sessão expirou por falta de uso. Entre de novo.",
  credenciais_invalidas: "Usuário ou senha incorretos.",
  muitas_tentativas: "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.",
  so_admin: "Só quem administra o assistente pode fazer isso.",
  primeiro_acesso_so_local: "Configure pelo próprio computador, abrindo o endereço 127.0.0.1 nele.",
  origem_ausente:
    "O navegador não informou a origem do pedido. Recarregue a página e tente de novo.",
  ja_configurado: "O assistente já foi configurado. Entre com seu usuário.",
  login_em_uso: "Esse usuário já existe. Escolha outro.",
  ultimo_admin: "O assistente precisa de pelo menos uma pessoa administradora ativa.",
  codigo_invalido: "Código inválido ou expirado. Peça um novo a quem administra o assistente.",
  login_invalido:
    "Usuário inválido: use de 3 a 32 caracteres (letras sem acento, números, ponto, hífen ou sublinhado).",
  nome_invalido: "Nome inválido: use de 1 a 60 caracteres.",
  senha_curta: "A senha precisa de pelo menos 10 caracteres.",
  senha_longa: "A senha pode ter no máximo 128 caracteres.",
  senha_igual_login: "A senha não pode ser igual ao usuário.",
  senha_atual_incorreta: "A senha atual não confere.",
};

const MENSAGENS_POR_STATUS: Readonly<Record<number, string>> = {
  400: "Requisição inválida.",
  401: "Sua sessão terminou. Entre de novo.",
  403: "Acesso negado.",
  404: "Não encontrado.",
  405: "Operação não permitida.",
  408: "O assistente demorou demais para responder. Tente de novo.",
  409: "Conflito: o item foi alterado ou já existe. Atualize e tente de novo.",
  413: "O arquivo é grande demais para o assistente aceitar.",
  415: "Tipo de arquivo não suportado. Envie um extrato em OFX ou CSV.",
  422: "Os dados enviados são inválidos.",
  429: "Muitas requisições seguidas. Aguarde um pouco e tente de novo.",
  500: "Erro interno no assistente. Tente de novo.",
  502: "O assistente está indisponível no momento. Tente de novo.",
  503: "O assistente está indisponível no momento. Tente de novo.",
  504: "O assistente demorou demais para responder. Tente de novo.",
};

const MAX_ESPERA_S = 24 * 60 * 60;

/** `Retry-After` em segundos inteiros (1..86400); data HTTP ou lixo viram `undefined`. */
export function lerRetryAfter(valor: string | null | undefined): number | undefined {
  if (valor === null || valor === undefined || !/^\s*\d{1,6}\s*$/.test(valor)) {
    return undefined;
  }
  const segundos = Number.parseInt(valor, 10);
  return segundos >= 1 ? Math.min(segundos, MAX_ESPERA_S) : undefined;
}

/** Erro local (sem resposta HTTP). */
export function criarErroLocal(codigo: CodigoErroLocal): ErroApi {
  return new ErroApi({ status: 0, codigo, mensagem: MENSAGENS_LOCAIS[codigo] });
}

function mensagemPara(status: number, codigo: string, linha?: number, coluna?: string): string {
  // Status com mensagem propria vencem o codigo generico (ex.: 413 e 415).
  const base =
    status === 413 || status === 415
      ? MENSAGENS_POR_STATUS[status]
      : (MENSAGENS_POR_CODIGO[codigo] ?? MENSAGENS_POR_STATUS[status]);
  const texto =
    base ??
    (status >= 500
      ? "Erro interno no assistente. Tente de novo."
      : `Erro inesperado (código ${status}).`);
  if (linha === undefined) {
    return texto;
  }
  const local = coluna === undefined ? `linha ${linha}` : `linha ${linha}, coluna ${coluna}`;
  return `${texto.replace(/\.$/, "")} (${local}).`;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/**
 * Converte um corpo RFC 7807 (ja lido como JSON, ou `undefined`) em `ErroApi`.
 * So campos validados e de formato restrito sao aproveitados; `detail`, `title` e
 * qualquer outro texto livre do servidor sao ignorados.
 */
export function erroDeProblema(status: number, corpo: unknown): ErroApi {
  let codigo = `http_${status}`;
  let linha: number | undefined;
  let coluna: string | undefined;
  if (ehObjeto(corpo)) {
    const tipo = corpo.type;
    if (typeof tipo === "string" && tipo.startsWith(PREFIXO_TIPO)) {
      const sufixo = tipo.slice(PREFIXO_TIPO.length);
      if (PADRAO_CODIGO.test(sufixo)) {
        codigo = sufixo;
      }
    }
    const l = corpo.linha;
    if (typeof l === "number" && Number.isSafeInteger(l) && l > 0) {
      linha = l;
    }
    const c = corpo.coluna;
    if (linha !== undefined && typeof c === "string" && PADRAO_COLUNA.test(c)) {
      coluna = c;
    }
  }
  const mensagem = mensagemPara(status, codigo, linha, coluna);
  return new ErroApi({
    status,
    codigo,
    mensagem,
    ...(linha === undefined ? {} : { linha }),
    ...(coluna === undefined ? {} : { coluna }),
  });
}

// ---------------------------------------------------------------- cliente

export type MetodoHttp = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ConfigCliente {
  /** Base das rotas; relativa por padrao (`/api/v1`), mesma origem do site. */
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  /** Injecao para testes ou ambientes sem `fetch` global. */
  readonly fetch?: typeof fetch;
}

export interface OpcoesRequisicao {
  /** Objeto serializado como JSON, ou `FormData`/`Blob` enviados como estao. */
  readonly corpo?: unknown;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly cabecalhos?: Readonly<Record<string, string>>;
}

export interface ClienteApi {
  readonly baseUrl: string;
  requisitar<T>(metodo: MetodoHttp, caminho: string, opcoes?: OpcoesRequisicao): Promise<T>;
  get<T>(caminho: string, opcoes?: Omit<OpcoesRequisicao, "corpo">): Promise<T>;
  post<T>(caminho: string, corpo?: unknown, opcoes?: Omit<OpcoesRequisicao, "corpo">): Promise<T>;
  patch<T>(caminho: string, corpo?: unknown, opcoes?: Omit<OpcoesRequisicao, "corpo">): Promise<T>;
  put<T>(caminho: string, corpo?: unknown, opcoes?: Omit<OpcoesRequisicao, "corpo">): Promise<T>;
  delete<T>(caminho: string, opcoes?: Omit<OpcoesRequisicao, "corpo">): Promise<T>;
}

/**
 * Valida a base da API: precisa ser um caminho relativo a origem (`/api/v1`).
 * Rejeita esquema (`http:`), protocolo-relativa (`//host`, `/\\host`) e o que nao
 * comecar com "/": o site so fala com a propria origem (RNF-02).
 */
export function validarBaseApi(base: string): string {
  if (
    !base.startsWith("/") ||
    /^\/[/\\]/.test(base) ||
    /^[a-z][a-z0-9+.-]*:/i.test(base) ||
    /[\s?#\\]/.test(base)
  ) {
    throw new RangeError('base da API deve ser um caminho relativo como "/api/v1"');
  }
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

function juntarUrl(base: string, caminho: string): string {
  const c = caminho.startsWith("/") ? caminho : `/${caminho}`;
  const relativa = `${base}${c}`;
  // No navegador o fetch resolve URL relativa sozinho; fora dele (testes) resolvemos
  // contra a origem atual quando existir.
  const href = (globalThis as { location?: { href?: string } }).location?.href;
  return href === undefined ? relativa : new URL(relativa, href).toString();
}

function estaOffline(): boolean {
  const nav = (globalThis as { navigator?: { onLine?: boolean } }).navigator;
  return nav?.onLine === false;
}

function ehCorpoBinario(corpo: unknown): boolean {
  return (
    (typeof FormData !== "undefined" && corpo instanceof FormData) ||
    (typeof Blob !== "undefined" && corpo instanceof Blob) ||
    (typeof URLSearchParams !== "undefined" && corpo instanceof URLSearchParams)
  );
}

async function lerJson(resposta: Response): Promise<unknown> {
  const texto = await resposta.text();
  if (texto === "") {
    return undefined;
  }
  return JSON.parse(texto) as unknown;
}

/** No 429, anexa a espera do `Retry-After` (so o numero; nenhum outro cabecalho). */
function comEspera(erro: ErroApi, resposta: Response): ErroApi {
  if (resposta.status !== 429) {
    return erro;
  }
  const espera = lerRetryAfter(resposta.headers?.get("Retry-After"));
  if (espera === undefined) {
    return erro;
  }
  return new ErroApi({
    status: erro.status,
    codigo: erro.codigo,
    mensagem: erro.mensagem,
    esperaSegundos: espera,
  });
}

export function criarCliente(config: ConfigCliente = {}): ClienteApi {
  const baseUrl = validarBaseApi(config.baseUrl ?? BASE_API_PADRAO);
  const timeoutPadrao = config.timeoutMs ?? TIMEOUT_PADRAO_MS;

  async function requisitar<T>(
    metodo: MetodoHttp,
    caminho: string,
    opcoes: OpcoesRequisicao = {},
  ): Promise<T> {
    const executarFetch = config.fetch ?? globalThis.fetch;
    const externo = opcoes.signal;
    if (externo?.aborted) {
      throw criarErroLocal("cancelado");
    }

    const controle = new AbortController();
    let estourou = false;
    const timeoutMs = opcoes.timeoutMs ?? timeoutPadrao;
    const relogio = setTimeout(() => {
      estourou = true;
      controle.abort();
    }, timeoutMs);
    const repassarCancelamento = (): void => controle.abort();
    externo?.addEventListener("abort", repassarCancelamento, { once: true });

    const cabecalhos: Record<string, string> = {
      Accept: `application/json, ${MEDIA_TYPE_PROBLEMA}`,
      ...opcoes.cabecalhos,
    };
    let corpo: BodyInit | undefined;
    if (opcoes.corpo !== undefined) {
      if (ehCorpoBinario(opcoes.corpo)) {
        corpo = opcoes.corpo as BodyInit;
      } else {
        corpo = JSON.stringify(opcoes.corpo);
        cabecalhos["Content-Type"] = "application/json";
      }
    }

    try {
      let resposta: Response;
      try {
        resposta = await executarFetch(juntarUrl(baseUrl, caminho), {
          method: metodo,
          headers: cabecalhos,
          signal: controle.signal,
          credentials: "same-origin",
          ...(corpo === undefined ? {} : { body: corpo }),
        });
      } catch {
        if (estourou) {
          throw criarErroLocal("timeout");
        }
        if (externo?.aborted) {
          throw criarErroLocal("cancelado");
        }
        throw criarErroLocal(estaOffline() ? "offline" : "rede");
      }

      let conteudo: unknown;
      try {
        conteudo = resposta.status === 204 ? undefined : await lerJson(resposta);
      } catch {
        if (estourou) {
          throw criarErroLocal("timeout");
        }
        if (externo?.aborted) {
          throw criarErroLocal("cancelado");
        }
        if (!resposta.ok) {
          throw comEspera(erroDeProblema(resposta.status, undefined), resposta);
        }
        throw criarErroLocal("resposta_invalida");
      }

      if (!resposta.ok) {
        throw comEspera(erroDeProblema(resposta.status, conteudo), resposta);
      }
      return conteudo as T;
    } finally {
      clearTimeout(relogio);
      externo?.removeEventListener("abort", repassarCancelamento);
    }
  }

  return {
    baseUrl,
    requisitar,
    get: (caminho, opcoes) => requisitar("GET", caminho, opcoes),
    post: (caminho, corpo, opcoes) => requisitar("POST", caminho, { ...opcoes, corpo }),
    patch: (caminho, corpo, opcoes) => requisitar("PATCH", caminho, { ...opcoes, corpo }),
    put: (caminho, corpo, opcoes) => requisitar("PUT", caminho, { ...opcoes, corpo }),
    delete: (caminho, opcoes) => requisitar("DELETE", caminho, opcoes),
  };
}
