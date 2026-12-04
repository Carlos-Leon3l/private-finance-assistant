import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Categoria } from "../../../nucleo";
import {
  destinosParaExclusao,
  erroDoCampoDestino,
  MENSAGEM_DESTINO_OBRIGATORIO,
  mensagemDeErro,
  pedeRecarregarCategorias,
  todosOsDestinos,
} from "../../../nucleo/dominio/categorias";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Folha } from "../../componentes/Folha";
import { useExcluirCategoria } from "../../hooks";
import type { Envio, Envios } from "./apoio";
import estilos from "./Categorias.module.css";
import { SeletorDestino } from "./SeletorDestino";

export interface PropsFolhaMover {
  readonly aberta: boolean;
  /** Categoria em uso que o usuario quer excluir. */
  readonly categoria: Categoria | null;
  /** Todas as categorias (inclusive inativas): o dominio filtra os destinos validos. */
  readonly categorias: readonly Categoria[];
  readonly offline: boolean;
  readonly envios: Envios;
  /** A categoria tem meta mensal: avisa que ela nao vai junto com as transacoes. */
  readonly temMeta?: boolean;
  /** Recarrega as categorias (a lista ficou velha: destino recusado ou origem sumiu). */
  readonly onRecarregar: () => void;
  readonly onFechar: () => void;
  readonly onConcluir: (mensagem: string) => void;
}

/**
 * Excluir categoria EM USO (a API respondeu 409 `categoria_em_uso`): o destino e
 * obrigatorio. Aparecem todas as ativas diferentes da origem: mesmo tipo primeiro, outros
 * tipos num grupo separado.
 */
export function FolhaMover({
  aberta,
  categoria,
  categorias,
  offline,
  envios,
  temMeta = false,
  onRecarregar,
  onFechar,
  onConcluir,
}: PropsFolhaMover) {
  const idForm = useId();
  const excluir = useExcluirCategoria();
  const [destino, setDestino] = useState("");
  const [erroDestino, setErroDestino] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | undefined>(undefined);
  const enviando = excluir.isPending;

  const envio = useRef<Envio | null>(null);
  const destinos = useMemo(
    () =>
      categoria === null
        ? { mesmoTipo: [], outrosTipos: [] }
        : destinosParaExclusao(categorias, categoria),
    [categorias, categoria],
  );
  const opcoes = useMemo(() => todosOsDestinos(destinos), [destinos]);

  // A lista recarregou e o destino escolhido nao vale mais (ex.: desativado): limpa a escolha.
  useEffect(() => {
    if (destino !== "" && !opcoes.some((c) => String(c.id) === destino)) {
      setDestino("");
    }
  }, [destino, opcoes]);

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
    const atual = envios.novoEnvio();
    envio.current = atual;
    excluir
      .mutateAsync({ categoriaId: categoria.id, moverPara: alvo.id, signal: atual.signal })
      .then(
        () =>
          onConcluir(
            `Categoria “${categoria.nome}” excluída; transações e regras foram para “${alvo.nome}”.`,
          ),
        (erro: unknown) => {
          const e = envios.tratarFalha(erro, "excluir_categoria");
          if (e === null) {
            return;
          }
          const doCampo = erroDoCampoDestino(e);
          setErroDestino(doCampo);
          setErroGeral(doCampo === undefined ? mensagemDeErro(e) : undefined);
          if (pedeRecarregarCategorias(e)) {
            onRecarregar();
          }
        },
      );
  };

  /** Fechar/Cancelar durante o envio CANCELA o envio de verdade (abort). */
  const fechar = () => {
    if (enviando) {
      envio.current?.cancelar();
    }
    onFechar();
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
        {temMeta ? <Aviso tom="info">A meta desta categoria não é transferida.</Aviso> : null}
        {semDestino ? (
          <Aviso tom="alerta">
            Não há outra categoria ativa para receber as transações. Crie ou ative uma categoria e
            tente de novo.
          </Aviso>
        ) : (
          <SeletorDestino
            rotulo="Mover transações para"
            name="mover_para"
            value={destino}
            required
            aria-required="true"
            origem={categoria ?? { tipo: "saida" }}
            destinos={destinos}
            dica="Só categorias ativas. As do mesmo tipo vêm primeiro; as de outros tipos mostram o tipo."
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
