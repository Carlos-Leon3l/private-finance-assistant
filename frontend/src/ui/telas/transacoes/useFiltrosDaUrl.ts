import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router";
import {
  type FiltrosTela,
  filtrosParaUrl,
  lerFiltrosDaUrl,
} from "../../../nucleo/dominio/transacoes";

export interface OpcoesAlteracao {
  /** `true` troca a entrada atual do historico (ex.: busca digitada) em vez de empilhar. */
  readonly substituir?: boolean;
}

/**
 * Filtros da tela vivem SO na URL (`?mes=&categoria=&estado=&busca=`): sobrevivem a recarregar
 * e a voltar/avancar. Valores invalidos sao ignorados na leitura e somem na proxima escrita.
 */
export function useFiltrosDaUrl() {
  const [parametros, setParametros] = useSearchParams();
  const texto = parametros.toString();
  // Depende do TEXTO da URL: o objeto de filtros so muda quando a URL muda de verdade.
  const filtros = useMemo(() => lerFiltrosDaUrl(new URLSearchParams(texto)), [texto]);

  const alterar = useCallback(
    (mudanca: (atual: FiltrosTela) => FiltrosTela, opcoes: OpcoesAlteracao = {}) => {
      setParametros((atuais) => filtrosParaUrl(mudanca(lerFiltrosDaUrl(atuais))), {
        replace: opcoes.substituir === true,
        preventScrollReset: true,
      });
    },
    [setParametros],
  );

  return { filtros, alterar };
}
