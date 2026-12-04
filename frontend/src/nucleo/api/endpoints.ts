/**
 * Funcoes tipadas para cada rota de `/api/v1`, sobre o `ClienteApi`.
 *
 * - Tipos vem de `schema.d.ts` (gerado do OpenAPI por `npm run gerar:api`): se o backend
 *   mudar o contrato, `tsc` aponta aqui.
 * - Toda funcao aceita `AbortSignal` (via `OpcoesEndpoint`).
 * - Nada aqui escreve no console nem guarda payloads.
 */
import type { ClienteApi } from "./cliente";
import type { components, operations } from "./schema";

type Esquemas = components["schemas"];

/** Corpo JSON da resposta `status` da operacao `O` (amarra o tipo ao contrato gerado). */
type RespostaJson<
  O extends keyof operations,
  S extends number,
> = operations[O]["responses"] extends {
  [K in S]: { content: { "application/json": infer T } };
}
  ? T
  : never;

type Consulta<O extends keyof operations> = NonNullable<operations[O]["parameters"]["query"]>;

export type Saude = RespostaJson<"saude_api_v1_saude_get", 200>;
export type Mes = Esquemas["MesDto"];
export type Resumo = RespostaJson<"resumo_api_v1_resumo_get", 200>;
export type Analise = RespostaJson<"analise_api_v1_analise_get", 200>;
export type MesAnalise = Esquemas["MesAnaliseDto"];
export type CelulaAnalise = Esquemas["CelulaAnaliseDto"];
export type InsightApi = Esquemas["InsightDto"];
export type ItemGasto = Esquemas["ItemGastoDto"];
export type OrcamentoAnalise = Esquemas["OrcamentoAnaliseDto"];
export type Transacao = Esquemas["TransacaoDto"];
export type PaginaTransacoes = RespostaJson<"listar_transacoes_api_v1_transacoes_get", 200>;
export type Correcao = RespostaJson<"corrigir_api_v1_transacoes__transacao_id__patch", 200>;
export type CorrecaoEntrada = Esquemas["CorrecaoEntrada"];
export type Categoria = Esquemas["CategoriaDto"];
export type NovaCategoria = Esquemas["NovaCategoriaEntrada"];
export type AtualizacaoCategoria = Esquemas["AtualizarCategoriaEntrada"];
export type Regra = Esquemas["RegraDto"];
export type Orcamento = Esquemas["OrcamentoDto"];
export type Conta = Esquemas["ContaDto"];
export type Perfis = RespostaJson<"perfis_api_v1_perfis_get", 200>;
export type Importacao = Esquemas["ImportacaoDto"];
export type ResumoImportacao = RespostaJson<"importar_api_v1_importacoes_post", 201>;
export type Tarefa = Esquemas["TarefaDto"];
export type StatusTarefa = Esquemas["StatusTarefa"];
export type Reprocessamento = RespostaJson<
  "reprocessar_classificacao_api_v1_classificacao_reprocessar_post",
  202
>;

export type ConsultaTransacoes = Consulta<"listar_transacoes_api_v1_transacoes_get">;
/** Filtros da lista de transacoes (sem paginacao). */
export type FiltrosTransacoes = Omit<ConsultaTransacoes, "pagina" | "por_pagina">;
export type ConsultaTarefas = Consulta<"listar_tarefas_api_v1_tarefas_get">;

export interface OpcoesEndpoint {
  readonly signal?: AbortSignal;
}

export interface EntradaImportacao {
  /** Extrato `.ofx` ou `.csv`. */
  readonly arquivo: Blob;
  /** Nome enviado no multipart; padrao: `File.name`, senao "extrato". */
  readonly nomeArquivo?: string;
  /** Perfil CSV (obrigatorio p/ CSV). */
  readonly perfil?: string;
  /** Apelido da conta (obrigatorio p/ CSV). */
  readonly conta_apelido?: string;
}

type ValorConsulta = string | number | boolean | null | undefined;

/** Monta `?a=1&b=x`, omitindo `undefined`, `null` e texto vazio. Ordem estavel (alfabetica). */
export function montarConsulta(parametros: Readonly<Record<string, ValorConsulta>>): string {
  const busca = new URLSearchParams();
  for (const chave of Object.keys(parametros).sort()) {
    const valor = parametros[chave];
    if (valor === undefined || valor === null || valor === "") {
      continue;
    }
    busca.append(chave, String(valor));
  }
  const texto = busca.toString();
  return texto === "" ? "" : `?${texto}`;
}

/** Id de rota: inteiro positivo (evita `/transacoes/../x` e afins). */
function id(valor: number): string {
  if (!Number.isSafeInteger(valor) || valor < 1) {
    throw new RangeError("id deve ser inteiro positivo");
  }
  return String(valor);
}

function opcoes(o: OpcoesEndpoint | undefined): { signal?: AbortSignal } {
  return o?.signal === undefined ? {} : { signal: o.signal };
}

export interface Endpoints {
  saude(o?: OpcoesEndpoint): Promise<Saude>;
  meses(o?: OpcoesEndpoint): Promise<Mes[]>;
  resumo(mes: string, o?: OpcoesEndpoint): Promise<Resumo>;
  /** Cubo mes x categoria do periodo `de`..`ate` (AAAA-MM-DD, inclusivos). */
  analise(de: string, ate: string, o?: OpcoesEndpoint): Promise<Analise>;
  transacoes(consulta?: ConsultaTransacoes, o?: OpcoesEndpoint): Promise<PaginaTransacoes>;
  corrigirTransacao(
    transacaoId: number,
    entrada: CorrecaoEntrada,
    o?: OpcoesEndpoint,
  ): Promise<Correcao>;
  categorias(incluirInativas?: boolean, o?: OpcoesEndpoint): Promise<Categoria[]>;
  criarCategoria(entrada: NovaCategoria, o?: OpcoesEndpoint): Promise<Categoria>;
  atualizarCategoria(
    categoriaId: number,
    entrada: AtualizacaoCategoria,
    o?: OpcoesEndpoint,
  ): Promise<Categoria>;
  excluirCategoria(categoriaId: number, moverPara?: number, o?: OpcoesEndpoint): Promise<void>;
  orcamentos(o?: OpcoesEndpoint): Promise<Orcamento[]>;
  definirOrcamento(
    categoriaId: number,
    limiteCentavos: number,
    o?: OpcoesEndpoint,
  ): Promise<Orcamento>;
  removerOrcamento(categoriaId: number, o?: OpcoesEndpoint): Promise<void>;
  regras(o?: OpcoesEndpoint): Promise<Regra[]>;
  atualizarRegra(regraId: number, ativa: boolean, o?: OpcoesEndpoint): Promise<Regra>;
  excluirRegra(regraId: number, o?: OpcoesEndpoint): Promise<void>;
  contas(o?: OpcoesEndpoint): Promise<Conta[]>;
  perfis(o?: OpcoesEndpoint): Promise<Perfis>;
  importacoes(o?: OpcoesEndpoint): Promise<Importacao[]>;
  importar(entrada: EntradaImportacao, o?: OpcoesEndpoint): Promise<ResumoImportacao>;
  desfazerImportacao(importacaoId: number, o?: OpcoesEndpoint): Promise<void>;
  tarefas(consulta?: ConsultaTarefas, o?: OpcoesEndpoint): Promise<Tarefa[]>;
  reprocessar(incluirRevisao?: boolean, o?: OpcoesEndpoint): Promise<Reprocessamento>;
}

export function criarEndpoints(cliente: ClienteApi): Endpoints {
  return {
    saude: (o) => cliente.get("/saude", opcoes(o)),
    meses: (o) => cliente.get("/meses", opcoes(o)),
    resumo: (mes, o) => cliente.get(`/resumo${montarConsulta({ mes })}`, opcoes(o)),
    analise: (de, ate, o) => cliente.get(`/analise${montarConsulta({ de, ate })}`, opcoes(o)),
    transacoes: (consulta = {}, o) =>
      cliente.get(`/transacoes${montarConsulta({ ...consulta })}`, opcoes(o)),
    corrigirTransacao: (transacaoId, entrada, o) =>
      cliente.patch(`/transacoes/${id(transacaoId)}`, entrada, opcoes(o)),
    categorias: (incluirInativas, o) =>
      cliente.get(
        `/categorias${montarConsulta({ incluir_inativas: incluirInativas === true ? true : undefined })}`,
        opcoes(o),
      ),
    criarCategoria: (entrada, o) => cliente.post("/categorias", entrada, opcoes(o)),
    atualizarCategoria: (categoriaId, entrada, o) =>
      cliente.patch(`/categorias/${id(categoriaId)}`, entrada, opcoes(o)),
    excluirCategoria: (categoriaId, moverPara, o) =>
      cliente.delete(
        `/categorias/${id(categoriaId)}${montarConsulta({
          mover_para: moverPara === undefined ? undefined : id(moverPara),
        })}`,
        opcoes(o),
      ),
    orcamentos: (o) => cliente.get("/orcamentos", opcoes(o)),
    definirOrcamento: (categoriaId, limiteCentavos, o) => {
      if (
        !Number.isSafeInteger(limiteCentavos) ||
        limiteCentavos < 1 ||
        limiteCentavos > 10 ** 12
      ) {
        throw new RangeError("limite deve ser um inteiro entre 1 e 10^12 centavos");
      }
      return cliente.put(
        `/orcamentos/${id(categoriaId)}`,
        { limite_centavos: limiteCentavos } satisfies Esquemas["OrcamentoEntrada"],
        opcoes(o),
      );
    },
    removerOrcamento: (categoriaId, o) =>
      cliente.delete(`/orcamentos/${id(categoriaId)}`, opcoes(o)),
    regras: (o) => cliente.get("/regras", opcoes(o)),
    atualizarRegra: (regraId, ativa, o) =>
      cliente.patch(
        `/regras/${id(regraId)}`,
        { ativa } satisfies Esquemas["RegraEntrada"],
        opcoes(o),
      ),
    excluirRegra: (regraId, o) => cliente.delete(`/regras/${id(regraId)}`, opcoes(o)),
    contas: (o) => cliente.get("/contas", opcoes(o)),
    perfis: (o) => cliente.get("/perfis", opcoes(o)),
    importacoes: (o) => cliente.get("/importacoes", opcoes(o)),
    importar: (entrada, o) => {
      const form = new FormData();
      const nome =
        entrada.nomeArquivo ??
        (typeof File !== "undefined" && entrada.arquivo instanceof File
          ? entrada.arquivo.name
          : "extrato");
      form.append("arquivo", entrada.arquivo, nome);
      if (entrada.perfil !== undefined && entrada.perfil !== "") {
        form.append("perfil", entrada.perfil);
      }
      if (entrada.conta_apelido !== undefined && entrada.conta_apelido !== "") {
        form.append("conta_apelido", entrada.conta_apelido);
      }
      return cliente.post("/importacoes", form, opcoes(o));
    },
    desfazerImportacao: (importacaoId, o) =>
      cliente.delete(`/importacoes/${id(importacaoId)}`, opcoes(o)),
    tarefas: (consulta = {}, o) =>
      cliente.get(`/tarefas${montarConsulta({ ...consulta })}`, opcoes(o)),
    reprocessar: (incluirRevisao, o) =>
      cliente.post(
        `/classificacao/reprocessar${montarConsulta({
          incluir_revisao: incluirRevisao === true ? true : undefined,
        })}`,
        undefined,
        opcoes(o),
      ),
  };
}
