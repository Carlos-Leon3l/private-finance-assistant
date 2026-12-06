/**
 * Apoio comum das telas de acesso: moldura (fora da casca), leitura dos erros da API e a
 * contagem regressiva do 429. Nenhuma senha ou codigo sai do estado do formulario.
 */
import {
  type FormEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router";
import {
  campoDoErro,
  codigoDoFragmento,
  type ErrosCampos,
  ehErroApi,
  formatarEspera,
  mensagemDeCampo,
} from "../../../nucleo";
import { useOffline } from "../../app/online";
import { Aviso, BannerOffline } from "../../componentes/Aviso";
import estilos from "./Acesso.module.css";

export interface PropsMoldura {
  readonly titulo: string;
  readonly descricao?: ReactNode;
  readonly children?: ReactNode;
  readonly rodape?: ReactNode;
}

/** Pagina publica: marca, um cartao com o titulo (h1) e o conteudo. Unico `<main>`. */
export function Moldura({ titulo, descricao, children, rodape }: PropsMoldura) {
  const offline = useOffline();
  useEffect(() => {
    const anterior = document.title;
    document.title = `${titulo} · Assistente financeiro`;
    return () => {
      document.title = anterior;
    };
  }, [titulo]);
  return (
    <div className={estilos.pagina}>
      <main id="conteudo" tabIndex={-1} className={estilos.conteudo}>
        <p className={estilos.marca}>
          <span className={estilos.marcaNome}>Assistente</span>
          <span className={estilos.marcaSub}>financeiro</span>
        </p>
        <BannerOffline offline={offline} />
        <div className={estilos.cartao}>
          <h1 className={estilos.titulo}>{titulo}</h1>
          {descricao === undefined ? null : <p className={estilos.descricao}>{descricao}</p>}
          {children}
        </div>
        {rodape === undefined ? null : <div className={estilos.rodape}>{rodape}</div>}
      </main>
    </div>
  );
}

export interface Falha {
  readonly campos: ErrosCampos;
  readonly geral?: string;
  /** 429: segundos ate poder tentar de novo. */
  readonly espera?: number;
  readonly codigo?: string;
}

const ESPERA_PADRAO_S = 60;

/** Converte o erro da API em mensagens por campo ou geral (nunca ecoa o que foi digitado). */
export function lerFalha(erro: unknown): Falha {
  if (!ehErroApi(erro)) {
    return { campos: {}, geral: "Algo deu errado. Tente de novo." };
  }
  if (erro.status === 429) {
    return {
      campos: {},
      geral: erro.mensagem,
      espera: erro.esperaSegundos ?? ESPERA_PADRAO_S,
      codigo: erro.codigo,
    };
  }
  const campo = campoDoErro(erro.codigo);
  if (campo !== undefined) {
    return {
      campos: { [campo]: mensagemDeCampo(erro.codigo) ?? erro.mensagem },
      codigo: erro.codigo,
    };
  }
  return { campos: {}, geral: erro.mensagem, codigo: erro.codigo };
}

/** Contagem regressiva (segundos inteiros) a partir de um prazo; 0 = liberado. */
export function useEspera(): { readonly restante: number; readonly iniciar: (s: number) => void } {
  const [prazo, setPrazo] = useState<number | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (prazo === null) {
      return;
    }
    const relogio = window.setInterval(() => {
      const t = Date.now();
      setAgora(t);
      if (t >= prazo) {
        setPrazo(null);
      }
    }, 1000);
    return () => window.clearInterval(relogio);
  }, [prazo]);
  const iniciar = useCallback((segundos: number) => {
    const t = Date.now();
    setAgora(t);
    setPrazo(t + Math.max(1, segundos) * 1000);
  }, []);
  const restante = prazo === null ? 0 : Math.max(0, Math.ceil((prazo - agora) / 1000));
  return { restante, iniciar };
}

/**
 * Regiao de erro geral do formulario: sempre montada (role="alert") para o leitor de tela
 * anunciar a mensagem quando ela entra. A contagem do 429 fica FORA da regiao viva (nao
 * repete o anuncio a cada segundo).
 */
export function ErroGeral({
  mensagem,
  restante,
}: {
  readonly mensagem: string | undefined;
  readonly restante: number;
}) {
  return (
    <>
      <div role="alert">
        {mensagem === undefined ? null : (
          <Aviso tom="erro" anunciar={false}>
            {mensagem}
          </Aviso>
        )}
      </div>
      {restante > 0 ? (
        <p className={estilos.espera}>Tente de novo em {formatarEspera(restante)}.</p>
      ) : null}
    </>
  );
}

/** Depois de um envio recusado, leva o foco ao primeiro campo com erro. */
export function useFocoNoErro(
  formulario: RefObject<HTMLFormElement | null>,
  erros: ErrosCampos,
): void {
  useEffect(() => {
    if (Object.keys(erros).length === 0) {
      return;
    }
    formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [erros, formulario]);
}

/**
 * Le o codigo do `#fragmento` uma vez e o apaga da barra de endereco (o historico fica sem
 * ele). Devolve o codigo formatado ou `null` (ausente/invalido).
 */
export function useCodigoDoFragmento(): string | null {
  const local = useLocation();
  const navegar = useNavigate();
  const [codigo] = useState(() => codigoDoFragmento(local.hash));
  const apagou = useRef(false);
  useEffect(() => {
    if (apagou.current || local.hash === "") {
      return;
    }
    apagou.current = true;
    // `replace` usa history.replaceState: o fragmento some da barra e do historico.
    void navegar({ pathname: local.pathname, search: local.search }, { replace: true });
  }, [local.hash, local.pathname, local.search, navegar]);
  return codigo;
}

/** `onSubmit` que nunca recarrega a pagina. */
export function aoEnviar(fn: () => void) {
  return (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    fn();
  };
}
