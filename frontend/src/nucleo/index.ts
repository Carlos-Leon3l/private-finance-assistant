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
export { formatarCentavos, paraCentavosInteiros } from "./dominio/dinheiro";
