import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import type { Categoria } from "../../../nucleo";
import {
  destinosParaExclusao,
  erroDoCampoDestino,
  MENSAGEM_DESTINO_OBRIGATORIO,
  mensagemDeErro,
  ROTULOS_TIPO_SINGULAR,
  rotuloDestino,
} from "../../../nucleo/dominio/categorias";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Seletor } from "../../componentes/Campo";
import { Folha } from "../../componentes/Folha";
import { useExcluirCategoria } from "../../hooks";
import { comoErro, foiCancelado } from "./apoio";
import estilos from "./Categorias.module.css";

export interface PropsFolhaMover {
  readonly aberta: boolean;
  /** Categoria em uso que o usuario quer excluir. */
  readonly categoria: Categoria | null;
  /** Todas as categorias (inclusive inativas): o dominio filtra os destinos validos. */
  readonly categorias: readonly Categoria[];
  readonly offline: boolean;
  readonly obterSinal: () => AbortSignal;
  readonly onFechar: () => void;
  readonly onConcluir: (mensagem: string) => void;
}

/**
 * Excluir categoria EM USO (a API respondeu 409 `categoria_em_uso`): o destino e
 * obrigatorio. So aparecem categorias ativas e diferentes da origem (mesmo tipo primeiro).
 */
export function FolhaMover({
  aberta,
  categoria,
  categorias,
  offline,
  obterSinal,
  onFechar,
  onConcluir,
}: PropsFolhaMover) {
  const idForm = useId();
  const excluir = useExcluirCategoria();
  const [destino, setDestino] = useState("");
  const [erroDestino, setErroDestino] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | undefined>(undefined);
  const enviando = excluir.isPending;

  const { opcoes, mesmoTipo } = useMemo(
    () =>
      categoria === null
        ? { opcoes: [], mesmoTipo: true }
        : destinosParaExclusao(categorias, categoria),
    [categorias, categoria],
  );

  const { reset: limpar } = excluir;
  useEffect(() => {
    if (aberta) {
      setDestino("");
      setErroDestino(undefined);
      setErroGeral(undefined);
      limpar();
    }
  }, [aberta, limpar]);

  const aoEnviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (enviando || offline || categoria === null) {
      return;
    }
    const alvo = opcoes.find((c) => String(c.id) === destino);
    if (alvo === undefined) {
      setErroDestino(MENSAGEM_DESTINO_OBRIGATORIO);
      return;
    }
    setErroDestino(undefined);
    setErroGeral(undefined);
    excluir.mutate(
      { categoriaId: categoria.id, moverPara: alvo.id, signal: obterSinal() },
      {
        onSuccess: () =>
          onConcluir(
            `Categoria “${categoria.nome}” excluída; transações e regras foram para “${alvo.nome}”.`,
          ),
        onError: (erro) => {
          const e = comoErro(erro);
          if (foiCancelado(e)) {
            return;
          }
          const doCampo = erroDoCampoDestino(e);
          setErroDestino(doCampo);
          setErroGeral(doCampo === undefined ? mensagemDeErro(e) : undefined);
        },
      },
    );
  };

  const fechar = () => {
    if (!enviando) {
      onFechar();
    }
  };

  const semDestino = opcoes.length === 0;
  const nome = categoria?.nome ?? "";
  return (
    <Folha
      aberta={aberta}
      onFechar={fechar}
      titulo={`Excluir “${nome}”`}
      descricao="Essa categoria ainda tem transações. Escolha para onde elas vão (as regras dela vão junto); depois ela é excluída."
      rodape={
        <div className={estilos.acoesFolha}>
          <Botao variante="secundario" onClick={fechar}>
            Cancelar
          </Botao>
          <Botao
            type="submit"
            form={idForm}
            variante="perigo"
            carregando={enviando}
            disabled={offline || semDestino}
          >
            Mover e excluir
          </Botao>
        </div>
      }
    >
      <form id={idForm} className={estilos.formulario} onSubmit={aoEnviar} noValidate>
        {erroGeral === undefined ? null : <Aviso tom="erro">{erroGeral}</Aviso>}
        {offline ? <Aviso tom="alerta">Sem conexão: exclua quando a rede voltar.</Aviso> : null}
        {semDestino ? (
          <Aviso tom="alerta">
            Não há outra categoria ativa para receber as transações. Crie ou ative uma categoria e
            tente de novo.
          </Aviso>
        ) : (
          <Seletor
            rotulo="Mover transações para"
            name="mover_para"
            value={destino}
            required
            aria-required="true"
            opcoes={[
              { valor: "", rotulo: "Escolha uma categoria" },
              ...opcoes.map((c) => ({ valor: String(c.id), rotulo: rotuloDestino(c, mesmoTipo) })),
            ]}
            dica={
              mesmoTipo && categoria !== null
                ? `Só categorias ativas do tipo ${ROTULOS_TIPO_SINGULAR[categoria.tipo].toLowerCase()}.`
                : "Não há outra categoria ativa do mesmo tipo: confira o tipo do destino."
            }
            erro={erroDestino}
            onChange={(e) => {
              setDestino(e.target.value);
              setErroDestino(undefined);
            }}
          />
        )}
      </form>
    </Folha>
  );
}
