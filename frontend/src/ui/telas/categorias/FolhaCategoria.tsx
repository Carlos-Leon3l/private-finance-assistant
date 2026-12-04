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
import {
  centavosParaCampo,
  mensagemErroMeta,
  parseReaisParaCentavos,
} from "../../../nucleo/dominio/orcamentos";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, Seletor } from "../../componentes/Campo";
import { Folha } from "../../componentes/Folha";
import {
  useAtualizarCategoria,
  useCriarCategoria,
  useDefinirOrcamento,
  useRemoverOrcamento,
} from "../../hooks";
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
  /**
   * Metas por categoria (centavos). `undefined`: ainda carregando ou indisponivel; o campo
   * de meta fica desligado e nenhuma meta e alterada.
   */
  readonly metas: ReadonlyMap<number, number> | undefined;
  readonly onFechar: () => void;
  /** Sucesso: a tela fecha a folha e mostra o toast com esta mensagem. */
  readonly onConcluir: (mensagem: string) => void;
}

/** Etapa que falhou ao salvar (cada uma tem o seu gatilho de invalidacao). */
type Etapa = "criar_categoria" | "atualizar_categoria" | "definir_orcamento" | "remover_orcamento";

const OPCOES_TIPO = TIPOS_CATEGORIA.map((t) => ({ valor: t, rotulo: ROTULOS_TIPO_SINGULAR[t] }));

/**
 * Criar (nome + tipo) ou editar: nome, meta mensal (so saida) e "Conta como investimento"
 * (so neutra). Ao editar, cada parte muda so se o valor mudou: nome/flag vao num PATCH,
 * a meta num PUT (definir) ou DELETE (vazio). Erros de nome aparecem NO campo.
 */
export function FolhaCategoria({
  aberta,
  edicao,
  offline,
  envios,
  metas,
  onFechar,
  onConcluir,
}: PropsFolhaCategoria) {
  const idForm = useId();
  const idDicaInvestimento = useId();
  const criar = useCriarCategoria();
  const atualizar = useAtualizarCategoria();
  const definir = useDefinirOrcamento();
  const remover = useRemoverOrcamento();
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoCategoria>("saida");
  const [investimento, setInvestimento] = useState(false);
  const [meta, setMeta] = useState("");
  const [erroNome, setErroNome] = useState<string | undefined>(undefined);
  const [erroMeta, setErroMeta] = useState<string | undefined>(undefined);
  const [erroGeral, setErroGeral] = useState<string | undefined>(undefined);
  const renomeando = edicao.modo === "renomear" ? edicao.categoria : undefined;
  const metaAtual = renomeando === undefined ? undefined : metas?.get(renomeando.id);
  const enviando = criar.isPending || atualizar.isPending || definir.isPending || remover.isPending;
  const tipoExibido = renomeando?.tipo ?? tipo;
  // Meta e investimento so existem para categoria ja criada (o id so existe depois).
  const mostraMeta = renomeando !== undefined && tipoExibido === "saida";
  const mostraInvestimento = renomeando !== undefined && tipoExibido === "neutra";

  // Os valores de abertura vem da ultima leitura; o efeito abaixo so roda ao abrir, para
  // um refetch durante a edicao nao apagar o que o usuario ja digitou.
  const abertura = useRef({ renomeando, metaAtual });
  abertura.current = { renomeando, metaAtual };
  const salvo = useRef<{
    readonly nome: string;
    readonly investimento: boolean;
    readonly meta: number | null;
  }>({
    nome: "",
    investimento: false,
    meta: null,
  });
  const { reset: limparCriar } = criar;
  const { reset: limparAtualizar } = atualizar;
  const { reset: limparDefinir } = definir;
  const { reset: limparRemover } = remover;
  useEffect(() => {
    if (aberta) {
      const { renomeando: alvo, metaAtual: meta0 } = abertura.current;
      // Ultimo estado salvo: uma nova tentativa compara com ele, nao com a leitura de abertura.
      salvo.current = {
        nome: alvo?.nome ?? "",
        investimento: alvo?.investimento ?? false,
        meta: meta0 ?? null,
      };
      setNome(alvo?.nome ?? "");
      setTipo(alvo?.tipo ?? "saida");
      setInvestimento(alvo?.investimento ?? false);
      setMeta(centavosParaCampo(meta0));
      setErroNome(undefined);
      setErroMeta(undefined);
      setErroGeral(undefined);
      limparCriar();
      limparAtualizar();
      limparDefinir();
      limparRemover();
    }
  }, [aberta, limparCriar, limparAtualizar, limparDefinir, limparRemover]);

  const envio = useRef<Envio | null>(null);

  const falhou = (erro: unknown, etapa: Etapa) => {
    const e = envios.tratarFalha(erro, etapa);
    if (e === null) {
      return;
    }
    if (etapa === "definir_orcamento" || etapa === "remover_orcamento") {
      setErroMeta(mensagemErroMeta(e));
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
    setErroMeta(undefined);

    if (renomeando === undefined) {
      const atual = envios.novoEnvio();
      envio.current = atual;
      criar.mutateAsync({ entrada: { nome, tipo }, signal: atual.signal }).then(
        (c) => onConcluir(`Categoria “${c.nome}” criada.`),
        (erro: unknown) => falhou(erro, "criar_categoria"),
      );
      return;
    }

    // Validacao da meta antes de qualquer envio: valor ruim nao muda nada no servidor.
    // `null` = remover a meta; numero = definir; `undefined` = sem mudanca (ou meta indisponivel).
    // Compara sempre com o ultimo estado salvo (`salvo`), que avanca a cada etapa concluida.
    const base = salvo.current;
    let novaMeta: number | null | undefined;
    if (tipoExibido === "saida" && metas !== undefined) {
      const texto = meta.trim();
      if (texto === "") {
        novaMeta = base.meta === null ? undefined : null;
      } else {
        const lido = parseReaisParaCentavos(texto);
        if (!lido.ok) {
          setErroMeta(lido.mensagem);
          return;
        }
        novaMeta = lido.centavos === base.meta ? undefined : lido.centavos;
      }
    }
    const nomeMudou = nome !== base.nome;
    const investimentoMudou = tipoExibido === "neutra" && investimento !== base.investimento;
    const atualizarCategoria = nomeMudou || investimentoMudou;
    if (!atualizarCategoria && novaMeta === undefined) {
      onConcluir(`Nenhuma alteração em “${base.nome}”.`);
      return;
    }

    const atual = envios.novoEnvio();
    envio.current = atual;
    const { signal } = atual;
    const categoriaId = renomeando.id;
    const mensagem = nomeMudou
      ? `Categoria renomeada para “${nome}”.`
      : `Categoria “${base.nome}” atualizada.`;
    let etapa: Etapa = "atualizar_categoria";
    const salvar = async () => {
      if (atualizarCategoria) {
        await atualizar.mutateAsync({
          categoriaId,
          entrada: {
            ...(nomeMudou ? { nome } : {}),
            ...(investimentoMudou ? { investimento } : {}),
          },
          signal,
        });
        // PATCH aplicado: uma nova tentativa nao reenvia nome/flag.
        salvo.current = {
          ...salvo.current,
          nome: nomeMudou ? nome : salvo.current.nome,
          investimento: investimentoMudou ? investimento : salvo.current.investimento,
        };
      }
      if (novaMeta === null) {
        etapa = "remover_orcamento";
        await remover.mutateAsync({ categoriaId, signal });
        salvo.current = { ...salvo.current, meta: null };
      } else if (novaMeta !== undefined) {
        etapa = "definir_orcamento";
        await definir.mutateAsync({ categoriaId, limiteCentavos: novaMeta, signal });
        salvo.current = { ...salvo.current, meta: novaMeta };
      }
    };
    salvar().then(
      () => onConcluir(mensagem),
      (erro: unknown) => falhou(erro, etapa),
    );
  };

  /** Fechar/Cancelar durante o envio CANCELA o envio de verdade (abort). */
  const fechar = () => {
    if (enviando) {
      envio.current?.cancelar();
    }
    onFechar();
  };

  const editando = renomeando !== undefined;
  return (
    <Folha
      aberta={aberta}
      onFechar={fechar}
      titulo={editando ? "Editar categoria" : "Nova categoria"}
      descricao={
        editando
          ? `Ajuste “${renomeando.nome}”. As transações e regras dela continuam ligadas.`
          : "O tipo decide onde a categoria conta: gastos, renda ou nenhum dos dois."
      }
      rodape={
        <div className={estilos.acoesFolha}>
          <Botao variante="secundario" onClick={fechar}>
            Cancelar
          </Botao>
          <Botao type="submit" form={idForm} carregando={enviando} disabled={offline}>
            {editando ? "Salvar" : "Criar categoria"}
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
        {editando ? (
          <p className={estilos.nota}>
            Tipo: <strong>{ROTULOS_TIPO_SINGULAR[renomeando.tipo]}</strong> (não muda depois de
            criada).
          </p>
        ) : (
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
        )}
        {!editando && tipo !== "entrada" ? (
          <p className={estilos.nota}>
            Depois de criada, você pode definir a meta mensal ou marcar como investimento.
          </p>
        ) : null}
        {mostraMeta ? (
          <Campo
            rotulo="Meta mensal (R$)"
            name="meta"
            value={meta}
            inputMode="decimal"
            autoComplete="off"
            placeholder="Sem meta"
            disabled={offline || metas === undefined}
            dica={
              metas === undefined
                ? "Não foi possível carregar a meta agora. Feche e tente de novo."
                : "Opcional: deixe vazio para não ter meta. Ex.: 1.200 ou 1.200,50."
            }
            erro={erroMeta}
            onChange={(e) => {
              setMeta(e.target.value);
              setErroMeta(undefined);
            }}
          />
        ) : null}
        {mostraInvestimento ? (
          <div>
            <label className={estilos.opcao}>
              <input
                type="checkbox"
                name="investimento"
                checked={investimento}
                disabled={offline}
                aria-describedby={idDicaInvestimento}
                onChange={(e) => setInvestimento(e.target.checked)}
              />
              Conta como investimento
            </label>
            <p id={idDicaInvestimento} className={estilos.dicaOpcao}>
              Aparece no cartão Total investido do Painel.
            </p>
          </div>
        ) : null}
      </form>
    </Folha>
  );
}
