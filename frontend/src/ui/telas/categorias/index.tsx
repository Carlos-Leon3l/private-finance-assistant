/**
 * Categorias e regras (RF-06). Categorias agrupadas por tipo; criar, renomear,
 * ativar/desativar e excluir (em uso -> "mover para" obrigatorio). Regras: listar,
 * ativar/desativar, excluir. As mutacoes invalidam painel e transacoes (regras do nucleo,
 * aplicadas pelos hooks).
 */
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { Categoria, Mutacao, Regra } from "../../../nucleo";
import { linhasDeRegras, mensagemDeErro, pedeDestino } from "../../../nucleo/dominio/categorias";
import { mapaMetas } from "../../../nucleo/dominio/orcamentos";
import { useAvisos } from "../../app/avisos";
import { useOffline } from "../../app/online";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { Dialogo } from "../../componentes/Dialogo";
import { ErroComRetentativa } from "../../componentes/Estados";
import { transicaoDePaginaDisponivel } from "../../componentes/presenca";
import { Skeleton } from "../../componentes/Skeleton";
import {
  useAtualizarCategoria,
  useAtualizarRegra,
  useCategorias,
  useExcluirCategoria,
  useExcluirRegra,
  useOrcamentos,
  useRegras,
} from "../../hooks";
import { comoErro, useEnvios, useOcupados, useUltimoNaoNulo } from "./apoio";
import { BlocoCategorias } from "./BlocoCategorias";
import { BlocoRegras } from "./BlocoRegras";
import estilos from "./Categorias.module.css";
import { type Edicao, FolhaCategoria } from "./FolhaCategoria";
import { FolhaMover } from "./FolhaMover";

const LINHAS_SKELETON = ["a", "b", "c", "d", "e"] as const;

function Carregando({ rotulo, linhas }: { readonly rotulo: string; readonly linhas: number }) {
  return (
    <div className={estilos.carregando} aria-busy="true">
      <p role="status" className="visualmente-oculto">
        {rotulo}
      </p>
      {LINHAS_SKELETON.slice(0, linhas).map((k) => (
        <div key={k} className={estilos.linhaSkeleton}>
          <Skeleton largura="10rem" altura="1.25rem" />
          <Skeleton largura="6rem" altura="2.75rem" forma="bloco" />
        </div>
      ))}
    </div>
  );
}

export default function Categorias() {
  const offline = useOffline();
  const navegar = useNavigate();
  const { mostrar } = useAvisos();
  const envios = useEnvios();
  const categorias = useCategorias(true);
  const regras = useRegras();
  const orcamentos = useOrcamentos();

  const alternarCategoria = useAtualizarCategoria();
  const excluirCategoria = useExcluirCategoria();
  const alternarRegra = useAtualizarRegra();
  const excluirRegra = useExcluirRegra();
  // Cada linha fica ocupada sozinha enquanto o envio dela anda; as outras seguem livres.
  const categoriasOcupadas = useOcupados();
  const regrasOcupadas = useOcupados();

  const [edicao, setEdicao] = useState<Edicao>({ modo: "criar" });
  const [folhaAberta, setFolhaAberta] = useState(false);
  const [aExcluir, setAExcluir] = useState<Categoria | null>(null);
  const [aMover, setAMover] = useState<Categoria | null>(null);
  const [regraAExcluir, setRegraAExcluir] = useState<Regra | null>(null);
  // Mantem o texto dos dialogos/folhas durante a animacao de saida.
  const excluindoVisivel = useUltimoNaoNulo(aExcluir);
  const movendoVisivel = useUltimoNaoNulo(aMover);
  const regraVisivel = useUltimoNaoNulo(regraAExcluir);

  const lista = categorias.data ?? [];
  // Sem metas carregadas (ainda ou erro): a lista segue sem o valor da meta.
  const metas = useMemo(
    () => (orcamentos.data === undefined ? undefined : mapaMetas(orcamentos.data)),
    [orcamentos.data],
  );
  const linhas = useMemo(
    () => linhasDeRegras(regras.data ?? [], categorias.data ?? []),
    [regras.data, categorias.data],
  );

  /** Erro de uma acao: cancelado so invalida (em `tratarFalha`); os demais viram toast. */
  const falhou = (erro: unknown, gatilho: Mutacao) => {
    const e = envios.tratarFalha(erro, gatilho);
    if (e === null) {
      return;
    }
    mostrar(mensagemDeErro(e), "erro");
    if (e.status === 404) {
      // O item sumiu (outra aba, desfazer importacao...): traz a lista atual.
      void categorias.refetch();
      void regras.refetch();
    }
  };

  const abrirCriacao = () => {
    setEdicao({ modo: "criar" });
    setFolhaAberta(true);
  };

  const aoAlternarCategoria = (c: Categoria) => {
    if (offline || !categoriasOcupadas.marcar(c.id)) {
      return;
    }
    alternarCategoria
      .mutateAsync({
        categoriaId: c.id,
        entrada: { ativa: !c.ativa },
        signal: envios.novoEnvio().signal,
      })
      .then(
        (nova) => mostrar(`Categoria “${nova.nome}” ${nova.ativa ? "ativada" : "desativada"}.`),
        (erro: unknown) => falhou(erro, "atualizar_categoria"),
      )
      .finally(() => categoriasOcupadas.soltar(c.id));
  };

  const confirmarExclusao = () => {
    const c = aExcluir;
    if (c === null || excluirCategoria.isPending || offline) {
      return;
    }
    excluirCategoria.mutateAsync({ categoriaId: c.id, signal: envios.novoEnvio().signal }).then(
      () => {
        setAExcluir(null);
        mostrar(`Categoria “${c.nome}” excluída.`);
      },
      (erro: unknown) => {
        setAExcluir(null);
        if (pedeDestino(comoErro(erro))) {
          // Em uso: escolher o destino passa a ser obrigatorio.
          setAMover(c);
        } else {
          falhou(erro, "excluir_categoria");
        }
      },
    );
  };

  const aoAlternarRegra = (r: Regra) => {
    if (offline || !regrasOcupadas.marcar(r.id)) {
      return;
    }
    alternarRegra
      .mutateAsync({ regraId: r.id, ativa: !r.ativa, signal: envios.novoEnvio().signal })
      .then(
        (nova) => mostrar(`Regra ${nova.ativa ? "ativada" : "desativada"}.`),
        (erro: unknown) => falhou(erro, "atualizar_regra"),
      )
      .finally(() => regrasOcupadas.soltar(r.id));
  };

  const confirmarExclusaoRegra = () => {
    const r = regraAExcluir;
    if (r === null || excluirRegra.isPending || offline) {
      return;
    }
    excluirRegra.mutateAsync({ regraId: r.id, signal: envios.novoEnvio().signal }).then(
      () => {
        setRegraAExcluir(null);
        mostrar("Regra excluída.");
      },
      (erro: unknown) => {
        setRegraAExcluir(null);
        falhou(erro, "excluir_regra");
      },
    );
  };

  const categoriaDaRegra =
    regraVisivel === null
      ? ""
      : (linhas.find((l) => l.regra.id === regraVisivel.id)?.nomeCategoria ?? "");

  return (
    <div className={estilos.pagina}>
      <header className={estilos.cabecalho}>
        <div className={estilos.titulos}>
          <h1>Categorias</h1>
          <p className={estilos.resumo}>
            As categorias organizam seus gastos; as regras classificam sozinhas as próximas
            transações.
          </p>
        </div>
        <Botao onClick={abrirCriacao} disabled={offline || categorias.data === undefined}>
          Nova categoria
        </Botao>
      </header>

      <section className={estilos.secao} aria-labelledby="categorias-por-tipo">
        <h2 id="categorias-por-tipo" className="visualmente-oculto">
          Categorias por tipo
        </h2>
        {categorias.isPending ? (
          <Cartao>
            <Carregando rotulo="Carregando categorias…" linhas={5} />
          </Cartao>
        ) : categorias.isError ? (
          <ErroComRetentativa
            titulo="Não consegui carregar as categorias"
            mensagem={comoErro(categorias.error).mensagem}
            tentando={categorias.isFetching}
            onTentarNovamente={() => void categorias.refetch()}
          />
        ) : (
          <>
            {orcamentos.isError ? (
              <Aviso tom="alerta">
                Não consegui carregar as metas agora. As categorias seguem disponíveis.
              </Aviso>
            ) : null}
            <BlocoCategorias
              categorias={lista}
              offline={offline}
              ocupada={categoriasOcupadas.tem}
              metas={metas}
              onCriar={abrirCriacao}
              onRenomear={(c) => {
                setEdicao({ modo: "renomear", categoria: c });
                setFolhaAberta(true);
              }}
              onAlternar={aoAlternarCategoria}
              onExcluir={setAExcluir}
            />
          </>
        )}
      </section>

      <Cartao titulo="Regras automáticas">
        <p className={estilos.descricaoGrupo}>
          Quando a descrição de uma transação contém o padrão, ela vai sozinha para a categoria
          indicada.
        </p>
        {regras.isPending ? (
          <Carregando rotulo="Carregando regras…" linhas={3} />
        ) : regras.isError ? (
          <ErroComRetentativa
            nivel={3}
            titulo="Não consegui carregar as regras"
            mensagem={comoErro(regras.error).mensagem}
            tentando={regras.isFetching}
            onTentarNovamente={() => void regras.refetch()}
          />
        ) : (
          <BlocoRegras
            linhas={linhas}
            offline={offline}
            ocupada={regrasOcupadas.tem}
            onAlternar={aoAlternarRegra}
            onExcluir={setRegraAExcluir}
            onIrParaTransacoes={() =>
              void navegar("/transacoes", { viewTransition: transicaoDePaginaDisponivel() })
            }
          />
        )}
      </Cartao>

      <FolhaCategoria
        aberta={folhaAberta}
        edicao={edicao}
        offline={offline}
        envios={envios}
        metas={metas}
        onFechar={() => setFolhaAberta(false)}
        onConcluir={(mensagem) => {
          setFolhaAberta(false);
          mostrar(mensagem);
        }}
      />

      <FolhaMover
        aberta={aMover !== null}
        categoria={movendoVisivel}
        categorias={lista}
        offline={offline}
        envios={envios}
        temMeta={movendoVisivel !== null && metas?.has(movendoVisivel.id) === true}
        onRecarregar={() => void categorias.refetch()}
        onFechar={() => setAMover(null)}
        onConcluir={(mensagem) => {
          setAMover(null);
          mostrar(mensagem);
        }}
      />

      <Dialogo
        aberto={aExcluir !== null}
        perigo
        titulo={`Excluir “${excluindoVisivel?.nome ?? ""}”?`}
        descricao="A categoria some da lista. Se ela tiver transações, você vai escolher para onde movê-las (as regras dela vão junto)."
        rotuloConfirmar="Excluir categoria"
        confirmando={excluirCategoria.isPending}
        onConfirmar={confirmarExclusao}
        onCancelar={() => setAExcluir(null)}
      />

      <Dialogo
        aberto={regraAExcluir !== null}
        perigo
        titulo="Excluir regra?"
        descricao={`Transações com “${regraVisivel?.padrao ?? ""}” deixam de ir sozinhas para “${categoriaDaRegra}”. As já classificadas continuam como estão.`}
        rotuloConfirmar="Excluir regra"
        confirmando={excluirRegra.isPending}
        onConfirmar={confirmarExclusaoRegra}
        onCancelar={() => setRegraAExcluir(null)}
      />
    </div>
  );
}
