/**
 * API publica do nucleo: TypeScript puro, sem React, sem Vite, sem variaveis do bundler.
 * Qualquer framework de UI consome o nucleo por aqui.
 */

export {
  BASE_API_PADRAO,
  type ClienteApi,
  type CodigoErroLocal,
  type ConfigCliente,
  criarCliente,
  criarErroLocal,
  type DadosErroApi,
  ErroApi,
  ehErroApi,
  erroDeProblema,
  type MetodoHttp,
  type OpcoesRequisicao,
  TIMEOUT_PADRAO_MS,
  validarBaseApi,
} from "./api/cliente";
export {
  type AtualizacaoCategoria,
  type Categoria,
  type ConsultaTarefas,
  type ConsultaTransacoes,
  type Conta,
  type Correcao,
  type CorrecaoEntrada,
  criarEndpoints,
  type Endpoints,
  type EntradaImportacao,
  type FiltrosTransacoes,
  type Importacao,
  type Mes,
  montarConsulta,
  type NovaCategoria,
  type OpcoesEndpoint,
  type Orcamento,
  type PaginaTransacoes,
  type Perfis,
  type Regra,
  type Reprocessamento,
  type Resumo,
  type ResumoImportacao,
  type Saude,
  type StatusTarefa,
  type Tarefa,
  type Transacao,
} from "./api/endpoints";
export {
  compararDatasCivis,
  type DataCivil,
  dataCivilParaIso,
  diasNoMes,
  ehAnoBissexto,
  formatarDataCivil,
  lerDataCivil,
  NOMES_MESES,
  type NomeMes,
  nomeMes,
  tentarLerDataCivil,
  validarDataCivil,
} from "./dominio/datas";
export {
  formatarCentavos,
  formatarCentavosCompacto,
  paraCentavosInteiros,
} from "./dominio/dinheiro";
export {
  centavosParaCampo,
  formatarMetaReais,
  LIMITE_META_CENTAVOS,
  MENSAGEM_META_INVALIDA,
  MENSAGEM_META_MAXIMA,
  mapaMetas,
  mensagemErroMeta,
  parseReaisParaCentavos,
  type ResultadoValor,
} from "./dominio/orcamentos";
export {
  diasDoPeriodo,
  type LimitesPeriodo,
  MAX_DIAS_PERIODO,
  validarPeriodo,
} from "./dominio/periodo";
export { chaveRaiz, chaves, normalizarFiltros, RAIZES, type Raiz } from "./estado/chaves";
export {
  chavesInvalidadas,
  type Evento,
  filaConcluiu,
  type Gatilho,
  INVALIDACOES,
  type Mutacao,
} from "./estado/invalidacao";
export {
  haTarefasAtivas,
  INTERVALO_SAUDE_MS,
  INTERVALO_TAREFAS_MS,
  intervaloSaude,
  intervaloTarefas,
} from "./estado/polling";
export {
  type ArmazenamentoLocal,
  CHAVE_MENU,
  CHAVES_LOCAIS,
  type ChaveLocal,
  ESTADOS_MENU,
  type EstadoMenu,
  ehChaveLocal,
  ehEstadoMenu,
  gravarPreferencia,
  gravarPreferenciaMenu,
  lerPreferencia,
  lerPreferenciaMenu,
  MENU_PADRAO,
} from "./preferencias";
export {
  type ArmazenamentoTema,
  CHAVE_TEMA,
  ehTema,
  gravarPreferenciaTema,
  lerPreferenciaTema,
  obterArmazenamento,
  proximoTema,
  ROTULOS_TEMA,
  resolverTema,
  TEMA_PADRAO,
  TEMAS,
  type Tema,
  type TemaEfetivo,
} from "./tema";
