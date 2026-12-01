import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import type { Categoria } from "../../../nucleo";
import {
  DESCRICOES_TIPO,
  ehTipoCategoria,
  erroDoCampoNome,
  mensagemDeErro,
  ROTULOS_TIPO_SINGULAR,
  TAMANHO_MAXIMO_NOME,
  TIPOS_CATEGORIA,
  type TipoCategoria,
} from "../../../nucleo/dominio/categorias";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, Seletor } from "../../componentes/Campo";
import { Folha } from "../../componentes/Folha";
import { useAtualizarCategoria, useCriarCategoria } from "../../hooks";
import type { Envio, Envios } from "./apoio";
import estilos from "./Categorias.module.css";

export type Edicao =
  | { readonly modo: "criar" }
  | { readonly modo: "renomear"; readonly categoria: Categoria };

export interface PropsFolhaCategoria {
  readonly aberta: boolean;
  readonly edicao: Edicao;
  readonly offline: boolean;
  readonly envios: Envios;
  readonly onFechar: () => void;
  /** Sucesso: a tela fecha a folha e mostra o toast com esta mensagem. */
  readonly onConcluir: (mensagem: string) => void;
}

const OPCOES_TIPO = TIPOS_CATEGORIA.map((t) => ({ valor: t, rotulo: ROTULOS_TIPO_SINGULAR[t] }));

/** Criar (nome + tipo) ou renomear. Erros de nome vindos da API aparecem NO campo. */
export function FolhaCategoria({
  aberta,
  edicao,
  offline,
  envios,
  onFechar,
  onConcluir,
}: PropsFolhaCategoria) {
  const idForm = useId();
  const criar = useCriarCategoria();
  const atualizar = useAtualizarCategoria();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoCategoria>("saida");
  const [erroNome, setErroNome] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | undefined>(undefined);
  const renomeando = edicao.modo === "renomear" ? edicao.categoria : undefined;
  const enviando = criar.isPending || atualizar.isPending;

  // Cada abertura comeca limpa (a folha fica montada durante a animacao de saida).
  const { reset: limparCriar } = criar;
  const { reset: limparAtualizar } = atualizar;
  useEffect(() => {
    if (aberta) {
      setNome(renomeando?.nome ?? "");
      setTipo("saida");
      setErroNome(undefined);
      setErroGeral(undefined);
      limparCriar();
      limparAtualizar();
    }
  }, [aberta, renomeando, limparCriar, limparAtualizar]);

  const envio = useRef<Envio | null>(null);

  const falhou = (erro: unknown) => {
    const e = envios.tratarFalha(
      erro,
      renomeando === undefined ? "criar_categoria" : "atualizar_categoria",
    );
    if (e === null) {
      return;
    }
    const doCampo = erroDoCampoNome(e);
    setErroNome(doCampo);
    setErroGeral(doCampo === undefined ? mensagemDeErro(e) : undefined);
  };

  const aoEnviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    if (enviando || offline) {
      return;
    }
    setErroNome(undefined);
    setErroGeral(undefined);
    const atual = envios.novoEnvio();
    envio.current = atual;
    const { signal } = atual;
    if (renomeando === undefined) {
      criar
        .mutateAsync({ entrada: { nome, tipo }, signal })
        .then((c) => onConcluir(`Categoria “${c.nome}” criada.`), falhou);
    } else {
      atualizar
        .mutateAsync({ categoriaId: renomeando.id, entrada: { nome }, signal })
        .then((c) => onConcluir(`Categoria renomeada para “${c.nome}”.`), falhou);
    }
  };

  /** Fechar/Cancelar durante o envio CANCELA o envio de verdade (abort). */
  const fechar = () => {
    if (enviando) {
      envio.current?.cancelar();
    }
    onFechar();
  };

  return (
    <Folha
      aberta={aberta}
      onFechar={fechar}
      titulo={renomeando === undefined ? "Nova categoria" : "Renomear categoria"}
      descricao={
        renomeando === undefined
          ? "O tipo decide onde a categoria conta: gastos, renda ou nenhum dos dois."
          : `Novo nome para “${renomeando.nome}”. As transações e regras dela continuam ligadas.`
      }
      rodape={
        <div className={estilos.acoesFolha}>
          <Botao variante="secundario" onClick={fechar}>
            Cancelar
          </Botao>
          <Botao type="submit" form={idForm} carregando={enviando} disabled={offline}>
            {renomeando === undefined ? "Criar categoria" : "Salvar nome"}
          </Botao>
        </div>
      }
    >
      <form id={idForm} className={estilos.formulario} onSubmit={aoEnviar} noValidate>
        {erroGeral === undefined ? null : <Aviso tom="erro">{erroGeral}</Aviso>}
        {offline ? <Aviso tom="alerta">Sem conexão: salve quando a rede voltar.</Aviso> : null}
        <Campo
          rotulo="Nome"
          name="nome"
          value={nome}
          autoComplete="off"
          maxLength={TAMANHO_MAXIMO_NOME}
          required
          aria-required="true"
          dica={`Até ${TAMANHO_MAXIMO_NOME} caracteres.`}
          erro={erroNome}
          onChange={(e) => {
            setNome(e.target.value);
            setErroNome(undefined);
          }}
        />
        {renomeando === undefined ? (
          <Seletor
            rotulo="Tipo"
            name="tipo"
            value={tipo}
            opcoes={OPCOES_TIPO}
            dica={`${DESCRICOES_TIPO[tipo]} O tipo não muda depois de criada.`}
            onChange={(e) => {
              if (ehTipoCategoria(e.target.value)) {
                setTipo(e.target.value);
              }
            }}
          />
        ) : (
          <p className={estilos.nota}>
            Tipo: <strong>{ROTULOS_TIPO_SINGULAR[renomeando.tipo]}</strong> (não muda ao renomear).
          </p>
        )}
      </form>
    </Folha>
  );
}
