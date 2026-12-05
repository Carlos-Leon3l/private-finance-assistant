/** Resumo do dia (briefing): texto puro; a origem (IA ou automatico) fica discreta. */
import { formatarInstante } from "../../../nucleo/mercado";
import { useOffline } from "../../app/online";
import { Cartao } from "../../componentes/Cartao";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import { useBriefing } from "../../hooks";
import estilosPainel from "../painel/Painel.module.css";
import { mensagemDeErro } from "./apoio";
import estilos from "./Mercado.module.css";

export function BlocoResumoDia() {
  const briefing = useBriefing();
  const offline = useOffline();
  if (briefing.isError) {
    return (
      <Cartao>
        <ErroComRetentativa
          nivel={3}
          titulo="Não consegui carregar o resumo do dia"
          mensagem={mensagemDeErro(briefing.error, offline)}
          tentando={briefing.isFetching}
          onTentarNovamente={() => void briefing.refetch()}
        />
      </Cartao>
    );
  }
  if (briefing.isPending) {
    return (
      <Cartao titulo="Resumo do dia">
        <div aria-busy="true">
          <span className="visualmente-oculto">Carregando o resumo do dia</span>
          <Skeleton largura="100%" altura="1.1rem" />
          <Skeleton largura="80%" altura="1.1rem" />
        </div>
      </Cartao>
    );
  }
  const b = briefing.data;
  if (b === null) {
    return (
      <Cartao titulo="Resumo do dia">
        <p className={estilosPainel.nota}>
          Ainda não há resumo. Ele é escrito ao fim de cada coleta.
        </p>
      </Cartao>
    );
  }
  return (
    <Cartao titulo="Resumo do dia">
      <p className={estilos.resumo}>{b.texto}</p>
      <p className={estilos.origem}>
        {b.origem === "ia" ? "Escrito pela IA local" : "Texto automático (sem IA)"} ·{" "}
        {formatarInstante(b.gerado_em)}
      </p>
    </Cartao>
  );
}
