/**
 * Regras da tela Importar (RF-05), em TypeScript puro.
 *
 * - Validacao do arquivo ANTES de enviar (extensao `.ofx`/`.csv`, nao vazio, <= 5 MB). O
 *   servidor continua validando; isto so evita um envio inutil.
 * - Mensagens de erro em portugues claro. Nunca citam o conteudo do arquivo nem o nome dele:
 *   so usam status, codigo e linha/coluna ja validados pelo cliente HTTP.
 * - Progresso da fila de classificacao a partir de `GET /tarefas` (so quantidades).
 */

/** Limite do servidor (`LIMITE_UPLOAD`): 5 MB. */
export const LIMITE_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Limite dos campos de texto do formulario (iguais aos do servidor). */
export const TAMANHO_MAXIMO_APELIDO = 64;
export const TAMANHO_MAXIMO_PERFIL = 64;

export const EXTENSOES_ACEITAS = ".ofx,.csv";

export type FormatoExtrato = "ofx" | "csv";

/** Formato pela extensao do nome (sem diferenciar maiusculas). `null` se nao for aceito. */
export function formatoDoNome(nome: string): FormatoExtrato | null {
  const base = nome.replaceAll("\\", "/").split("/").pop() ?? "";
  const ponto = base.lastIndexOf(".");
  if (ponto < 0) {
    return null;
  }
  const ext = base
    .slice(ponto + 1)
    .trim()
    .toLowerCase();
  return ext === "ofx" || ext === "csv" ? ext : null;
}

export interface ArquivoCandidato {
  readonly nome: string;
  /** Tamanho em bytes. */
  readonly tamanho: number;
}

export type ResultadoValidacaoArquivo =
  | { readonly ok: true; readonly formato: FormatoExtrato }
  | { readonly ok: false; readonly erro: string };

/** Valida extensao, arquivo vazio e tamanho. A mensagem nao repete o nome do arquivo. */
export function validarArquivo(arquivo: ArquivoCandidato): ResultadoValidacaoArquivo {
  const formato = formatoDoNome(arquivo.nome);
  if (formato === null) {
    return {
      ok: false,
      erro: "Esse tipo de arquivo não é aceito. Escolha um extrato .ofx ou .csv exportado do banco.",
    };
  }
  if (!Number.isFinite(arquivo.tamanho) || arquivo.tamanho <= 0) {
    return {
      ok: false,
      erro: "O arquivo está vazio. Exporte o extrato de novo e tente outra vez.",
    };
  }
  if (arquivo.tamanho > LIMITE_UPLOAD_BYTES) {
    return {
      ok: false,
      erro: "O arquivo passa de 5 MB. Exporte um período menor do extrato e tente de novo.",
    };
  }
  return { ok: true, formato };
}

/** Tamanho legivel ("812 bytes", "34 KB", "4,2 MB"). */
export function formatarTamanho(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return "";
  }
  if (bytes < 1024) {
    return `${Math.trunc(bytes)} ${bytes === 1 ? "byte" : "bytes"}`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  const decimos = Math.round((bytes * 10) / (1024 * 1024));
  const inteiro = Math.trunc(decimos / 10);
  const fracao = decimos % 10;
  return fracao === 0 ? `${inteiro} MB` : `${inteiro},${fracao} MB`;
}

// ---------------------------------------------------------------- formulario

export interface EntradaFormulario {
  readonly formato: FormatoExtrato;
  readonly perfil: string;
  readonly apelido: string;
}

export interface ErrosFormulario {
  readonly perfil?: string;
  readonly apelido?: string;
}

/** CSV exige perfil e apelido da conta; OFX nao exige nada (o apelido e opcional). */
export function validarFormulario(entrada: EntradaFormulario): ErrosFormulario {
  const apelido = entrada.apelido.trim();
  const perfil = entrada.perfil.trim();
  const erros: { perfil?: string; apelido?: string } = {};
  if (apelido.length > TAMANHO_MAXIMO_APELIDO) {
    erros.apelido = `Use no máximo ${TAMANHO_MAXIMO_APELIDO} caracteres no apelido.`;
  }
  if (entrada.formato === "csv") {
    if (perfil === "") {
      erros.perfil = "Escolha o perfil do banco para ler este CSV.";
    } else if (perfil.length > TAMANHO_MAXIMO_PERFIL) {
      erros.perfil = "Esse perfil é inválido. Escolha outro da lista.";
    }
    if (apelido === "") {
      erros.apelido = "Dê um apelido para a conta deste CSV (ex.: Conta corrente).";
    }
  }
  return erros;
}

export function temErros(erros: ErrosFormulario): boolean {
  return erros.perfil !== undefined || erros.apelido !== undefined;
}

// ---------------------------------------------------------------- erros da API

/** Formato minimo de um erro do cliente HTTP (`ErroApi`). */
export interface ErroImportacaoApi {
  readonly status: number;
  readonly codigo: string;
  readonly mensagem: string;
  readonly linha?: number;
  readonly coluna?: string;
}

export type CampoErro = "arquivo" | "perfil" | "apelido";

export interface MensagemErroImportacao {
  readonly mensagem: string;
  /** Campo do formulario a que o erro se refere (para marcar `aria-invalid`). */
  readonly campo?: CampoErro;
}

function local(linha: number | undefined, coluna: string | undefined): string {
  if (linha === undefined) {
    return "";
  }
  return coluna === undefined ? ` na linha ${linha}` : ` na linha ${linha}, coluna “${coluna}”`;
}

/**
 * Mensagem clara para um erro do `POST /importacoes` (413, 415, 422...). So usa campos de
 * formato restrito (status, codigo, linha, coluna): nada do arquivo aparece.
 */
export function mensagemErroImportacao(erro: ErroImportacaoApi): MensagemErroImportacao {
  if (erro.status === 413) {
    return {
      mensagem:
        "O arquivo passa do limite de 5 MB do assistente. Exporte um período menor e tente de novo.",
      campo: "arquivo",
    };
  }
  if (erro.status === 415 || erro.codigo === "tipo_nao_suportado") {
    return {
      mensagem: "O assistente só aceita extratos .ofx ou .csv. Escolha outro arquivo.",
      campo: "arquivo",
    };
  }
  if (erro.status === 409) {
    return {
      mensagem:
        "Esse extrato entrou em conflito com uma importação em andamento ou recente. Atualize a página e tente de novo.",
    };
  }
  switch (erro.codigo) {
    case "arquivo_vazio":
      return {
        mensagem: "O arquivo está vazio. Exporte o extrato de novo e tente outra vez.",
        campo: "arquivo",
      };
    case "extrato_invalido":
      return {
        mensagem: `Não consegui ler o extrato: há um erro${local(erro.linha, erro.coluna)}. Confira se é o arquivo exportado pelo banco${erro.linha === undefined ? "" : " e se o perfil escolhido é o do banco certo"}.`,
        campo: "arquivo",
      };
    case "formato_nao_suportado":
      return {
        mensagem: "Esse formato de extrato ainda não é suportado. Tente exportar em OFX.",
        campo: "arquivo",
      };
    case "perfil_invalido":
      return {
        mensagem: "O perfil escolhido não pôde ser usado. Escolha outro perfil da lista.",
        campo: "perfil",
      };
    case "importacao_invalida":
      return {
        mensagem:
          "Não foi possível importar esse extrato. Para CSV, confira o perfil e o apelido da conta.",
      };
    case "validacao":
      return {
        mensagem: "Algum campo enviado está inválido. Confira o formulário e tente de novo.",
      };
    default:
      return { mensagem: erro.mensagem };
  }
}

// ---------------------------------------------------------------- resumo

export interface ContagensImportacao {
  readonly total: number;
  readonly novas: number;
  readonly duplicadas: number;
  readonly possiveis_duplicatas: number;
  readonly classificadas_por_regra: number;
  readonly enfileiradas: number;
}

export interface LinhaResumo {
  readonly chave: keyof ContagensImportacao;
  readonly rotulo: string;
  readonly valor: number;
  readonly explicacao: string;
}

/** Linhas do resumo da importacao, na ordem da tela. */
export function linhasResumo(c: ContagensImportacao): LinhaResumo[] {
  return [
    {
      chave: "novas",
      rotulo: "Novas",
      valor: c.novas,
      explicacao: "transações que entraram agora",
    },
    {
      chave: "duplicadas",
      rotulo: "Duplicadas",
      valor: c.duplicadas,
      explicacao: "já existiam e foram ignoradas",
    },
    {
      chave: "possiveis_duplicatas",
      rotulo: "Possíveis duplicatas",
      valor: c.possiveis_duplicatas,
      explicacao: "parecidas com outras; vale conferir",
    },
    {
      chave: "classificadas_por_regra",
      rotulo: "Classificadas por regra",
      valor: c.classificadas_por_regra,
      explicacao: "categoria definida pelas suas regras",
    },
    {
      chave: "enfileiradas",
      rotulo: "Na fila da IA",
      valor: c.enfileiradas,
      explicacao: "aguardando classificação automática",
    },
  ];
}

export const TITULO_JA_IMPORTADO = "Este arquivo já foi importado";

export interface TextoResultado {
  readonly titulo: string;
  readonly descricao: string;
  readonly tom: "sucesso" | "alerta";
}

export function textoResultado(r: ContagensImportacao & { readonly ja_importado: boolean }) {
  if (r.ja_importado) {
    return {
      titulo: TITULO_JA_IMPORTADO,
      descricao: "Nada foi alterado: as transações dele já estão no assistente.",
      tom: "alerta",
    } satisfies TextoResultado;
  }
  return {
    titulo: "Extrato importado",
    descricao: `${quantidade(r.total, "transação lida", "transações lidas")} no arquivo.`,
    tom: "sucesso",
  } satisfies TextoResultado;
}

/** "1 transação" / "3 transações" (inteiros, pt-BR). */
export function quantidade(n: number, singular: string, plural: string): string {
  const numero = Math.trunc(n).toLocaleString("pt-BR");
  return `${numero} ${Math.trunc(n) === 1 ? singular : plural}`;
}

// ---------------------------------------------------------------- fila

export type StatusFila = "pendente" | "processando" | "concluida" | "falhou";

export interface TarefaFila {
  readonly status: StatusFila;
  /** Quantidade de transacoes do lote. */
  readonly itens: number;
}

export interface ProgressoFila {
  /** Transacoes ainda esperando ou sendo classificadas. */
  readonly aguardando: number;
  /** Lotes que falharam (as transacoes ficam para revisao). */
  readonly lotesComFalha: number;
  readonly ativa: boolean;
  /**
   * 0..100 quando ha uma referencia (`enfileiradas` da ultima importacao); `null` quando so
   * da para dizer quantas faltam.
   */
  readonly porcentagem: number | null;
}

/**
 * Progresso a partir de `GET /tarefas`. `enfileiradas` (da importacao feita nesta visita)
 * serve de total; sem ela, mostramos so quantas faltam.
 */
export function progressoFila(
  tarefas: ReadonlyArray<TarefaFila> | undefined,
  enfileiradas?: number,
): ProgressoFila {
  let aguardando = 0;
  let lotesComFalha = 0;
  for (const t of tarefas ?? []) {
    if (t.status === "pendente" || t.status === "processando") {
      aguardando += Math.max(0, Math.trunc(t.itens));
    } else if (t.status === "falhou") {
      lotesComFalha += 1;
    }
  }
  const ativa = (tarefas ?? []).some((t) => t.status === "pendente" || t.status === "processando");
  let porcentagem: number | null = null;
  if (enfileiradas !== undefined && enfileiradas > 0) {
    const feitas = Math.max(0, enfileiradas - aguardando);
    porcentagem = Math.min(100, Math.round((feitas * 100) / enfileiradas));
  }
  return { aguardando, lotesComFalha, ativa, porcentagem };
}

export const AVISO_IA_OFFLINE =
  "A IA está desligada: a classificação continua quando o LM Studio estiver ligado.";

// ---------------------------------------------------------------- historico

/**
 * Data e hora de um instante ISO (`criada_em`), no fuso do navegador (ou no indicado).
 * Instante e diferente de data civil: aqui a conversao de fuso e o comportamento certo.
 */
export function formatarInstante(iso: string, fuso?: string): string {
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(fuso === undefined ? {} : { timeZone: fuso }),
  }).format(instante);
}

/** Importacoes da mais recente para a mais antiga (id crescente = ordem de criacao). */
export function maisRecentesPrimeiro<T extends { readonly id: number }>(itens: readonly T[]): T[] {
  return [...itens].sort((a, b) => b.id - a.id);
}

export interface ContaRotulavel {
  readonly id: number;
  readonly apelido: string | null;
  readonly banco: string;
  readonly numero_mascarado: string | null;
}

/** Nome curto da conta: apelido, senao banco (+ final mascarado). */
export function rotuloConta(conta: ContaRotulavel | undefined): string {
  if (conta === undefined) {
    return "Conta";
  }
  const apelido = conta.apelido?.trim();
  if (apelido) {
    return apelido;
  }
  const numero = conta.numero_mascarado?.trim();
  return numero ? `${conta.banco} ${numero}` : conta.banco;
}

/** Texto da confirmacao de "desfazer" (sem nada do arquivo). */
export function descricaoDesfazer(c: Pick<ContagensImportacao, "novas">): string {
  return `${quantidade(c.novas, "transação importada sai", "transações importadas saem")} do painel e da lista. As categorias e regras continuam. Isso não pode ser desfeito.`;
}
