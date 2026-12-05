/**
 * Manchetes dos feeds cadastrados. Titulo em TEXTO PURO (o React escapa; nada de HTML do
 * feed). O link vem da API (nunca do bundle) e abre em nova aba sem `opener`/`referrer`.
 */
import { formatarInstante } from "../../../nucleo/mercado";
import { useOffline } from "../../app/online";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Icone } from "../../componentes/Icone";
import { Skeleton } from "../../componentes/Skeleton";
import { useNoticias } from "../../hooks";
import estilosPainel from "../painel/Painel.module.css";
import { linkSeguro, mensagemDeErro } from "./apoio";
import estilos from "./Mercado.module.css";

export function BlocoManchetes({ onEditar }: { readonly onEditar: () => void }) {
  const noticias = useNoticias();
  const offline = useOffline();
  if (noticias.isError) {
    return (
      <Cartao>
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar as manchetes"
          mensagem={mensagemDeErro(noticias.error, offline)}
          tentando={noticias.isFetching}
          onTentarNovamente={() => void noticias.refetch()}
        />
      </Cartao>
    );
  }
  if (noticias.isPending) {
    return (
      <Cartao titulo="Manchetes">
        <div className={estilosPainel.esqueletoGrafico} aria-busy="true">
          <span className="visualmente-oculto">Carregando as manchetes</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} largura="100%" altura="2.25rem" />
          ))}
        </div>
      </Cartao>
    );
  }
  if (noticias.data.length === 0) {
    return (
      <Cartao titulo="Manchetes">
        <p className={estilosPainel.nota}>
          Nenhuma manchete ainda. Cadastre os feeds de notícias que você acompanha.{" "}
          <button type="button" className={estilosPainel.voltar} onClick={onEditar}>
            Cadastrar fontes
          </button>
        </p>
      </Cartao>
    );
  }
  return (
    <Cartao titulo="Manchetes">
      <ul className={estilos.manchetes}>
        {noticias.data.map((n) => {
          const href = linkSeguro(n.link);
          return (
            <li key={n.id} className={estilos.manchete}>
              {href === null ? (
                <span>{n.titulo}</span>
              ) : (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  <span>{n.titulo}</span>
                  <Icone nome="externo" tamanho={14} />
                  <span className="visualmente-oculto"> (abre em nova aba)</span>
                </a>
              )}
              <span className={estilos.fonteManchete}>
                {n.fonte_nome} · {formatarInstante(n.publicada_em)}
              </span>
            </li>
          );
        })}
      </ul>
    </Cartao>
  );
}
