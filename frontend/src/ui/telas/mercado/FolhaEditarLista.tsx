/**
 * Folha "Editar lista": "Minha lista" (cada pessoa edita a sua), "Lista da casa" (todos veem,
 * so quem administra edita) e fontes de noticias (idem). O escopo vai sempre explicito no
 * POST. Validacao no cliente com a mesma regra da API (ticker, nome, https, codigo ja na
 * casa); erros RFC 7807 viram texto amigavel por codigo. O servidor continua a autoridade.
 */
import { type FormEvent, useId, useMemo, useState } from "react";
import type {
  AtivoAcompanhado,
  EscopoAtivo,
  FonteNoticia,
  TipoAtivo,
} from "../../../nucleo/api/endpoints";
import {
  LIMITE_ATIVOS,
  LIMITE_PESSOAL,
  mensagemDoCodigoMercado,
  normalizarTicker,
  validarNome,
  validarTicker,
  validarUrlFeed,
} from "../../../nucleo/mercado";
import { useOffline } from "../../app/online";
import { Botao } from "../../componentes/Botao";
import { Campo, Seletor } from "../../componentes/Campo";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Folha } from "../../componentes/Folha";
import { Icone } from "../../componentes/Icone";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import {
  useAtivos,
  useAtualizarAtivo,
  useAtualizarFonte,
  useCriarAtivo,
  useCriarFonte,
  useEu,
  useFontesNoticias,
  useRemoverAtivo,
  useRemoverFonte,
} from "../../hooks";
import estilosCategorias from "../categorias/Categorias.module.css";
import estilosPainel from "../painel/Painel.module.css";
import { mensagemDeErro, ROTULOS_TIPO } from "./apoio";
import estilos from "./Mercado.module.css";

function ErroDaApi({ erro, offline }: { readonly erro: unknown; readonly offline: boolean }) {
  if (erro === null || erro === undefined) {
    return null;
  }
  return (
    <p className={estilos.erroApi} role="alert">
      <Icone nome="alerta" tamanho={16} />
      <span>{mensagemDeErro(erro, offline)}</span>
    </p>
  );
}

function Carregando({ rotulo }: { readonly rotulo: string }) {
  return (
    <div className={estilosCategorias.carregando} aria-busy="true">
      <span className="visualmente-oculto">{rotulo}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className={estilosCategorias.linhaSkeleton}>
          <Skeleton largura="50%" altura="1.1rem" />
          <Skeleton largura="25%" altura="1.1rem" />
        </div>
      ))}
    </div>
  );
}

const TIPOS = Object.keys(ROTULOS_TIPO) as TipoAtivo[];

function ItemAtivo({
  ativo,
  editavel,
  tambemNaCasa,
  offline,
}: {
  readonly ativo: AtivoAcompanhado;
  /** `false`: so leitura (membro vendo a lista da casa). */
  readonly editavel: boolean;
  /** Item pessoal cujo codigo a casa tambem acompanha. */
  readonly tambemNaCasa: boolean;
  readonly offline: boolean;
}) {
  const atualizar = useAtualizarAtivo();
  const remover = useRemoverAtivo();
  const erro = atualizar.error ?? remover.error;
  return (
    <li className={`${estilosCategorias.item} ${estilos.itemEmpilhado}`}>
      <div className={estilosCategorias.info}>
        <span className={estilosCategorias.nome}>
          {ativo.nome} <span className={estilos.codigo}>{ativo.codigo}</span>
        </span>
        <span className={estilosCategorias.selos}>
          <Selo tom="neutro" icone={null}>
            {ROTULOS_TIPO[ativo.tipo]}
          </Selo>
          {ativo.situacao === "nao_encontrado" ? (
            <Selo tom="alerta">Código não encontrado na fonte</Selo>
          ) : null}
          {ativo.situacao === "indisponivel" ? <Selo tom="alerta">Fonte indisponível</Selo> : null}
          {tambemNaCasa ? (
            <Selo tom="neutro" icone="casa">
              Também na lista da casa
            </Selo>
          ) : null}
          {!editavel && !ativo.ativo ? <Selo tom="neutro">Pausado</Selo> : null}
        </span>
        <ErroDaApi erro={erro} offline={offline} />
      </div>
      {editavel ? (
        <div className={estilosCategorias.acoes}>
          <label className={estilos.alternar}>
            <input
              type="checkbox"
              checked={ativo.ativo}
              disabled={offline || atualizar.isPending}
              onChange={(e) =>
                atualizar.mutate({ ativoId: ativo.id, entrada: { ativo: e.target.checked } })
              }
            />
            Acompanhar {ativo.codigo}
          </label>
          <Botao
            variante="fantasma"
            className={estilosCategorias.botaoPerigo}
            disabled={offline}
            carregando={remover.isPending}
            onClick={() => remover.mutate({ ativoId: ativo.id })}
          >
            Remover {ativo.codigo}
          </Botao>
        </div>
      ) : null}
    </li>
  );
}

const TEXTOS_ESCOPO: Readonly<
  Record<EscopoAtivo, { readonly titulo: string; readonly botao: string; readonly cheio: string }>
> = {
  pessoal: {
    titulo: "Novo ativo na minha lista",
    botao: "Adicionar à minha lista",
    cheio: `Sua lista já tem ${LIMITE_PESSOAL} ativos, o máximo. Remova um para incluir outro.`,
  },
  casa: {
    titulo: "Novo ativo na lista da casa",
    botao: "Adicionar à lista da casa",
    cheio: `A lista da casa já tem ${LIMITE_ATIVOS} ativos, o máximo. Remova um para incluir outro.`,
  },
};

function NovoAtivo({
  escopo,
  total,
  codigosDaCasa,
  offline,
}: {
  readonly escopo: EscopoAtivo;
  readonly total: number;
  /** Codigos ja na casa: na lista pessoal, avisa antes de enviar (409 `ja_na_casa`). */
  readonly codigosDaCasa: ReadonlySet<string>;
  readonly offline: boolean;
}) {
  const criar = useCriarAtivo();
  const idTitulo = useId();
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoAtivo>("acao");
  const [erros, setErros] = useState<{ codigo?: string; nome?: string }>({});
  const textos = TEXTOS_ESCOPO[escopo];
  const cheio = total >= (escopo === "casa" ? LIMITE_ATIVOS : LIMITE_PESSOAL);

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    let eCodigo = validarTicker(codigo);
    if (eCodigo === null && escopo === "pessoal" && codigosDaCasa.has(normalizarTicker(codigo))) {
      eCodigo = mensagemDoCodigoMercado("ja_na_casa") ?? null;
    }
    const eNome = validarNome(nome);
    setErros({
      ...(eCodigo === null ? {} : { codigo: eCodigo }),
      ...(eNome === null ? {} : { nome: eNome }),
    });
    if (eCodigo !== null || eNome !== null || offline || cheio) {
      return;
    }
    criar.mutate(
      { entrada: { codigo: normalizarTicker(codigo), nome: nome.trim(), tipo, escopo } },
      {
        onSuccess: () => {
          setCodigo("");
          setNome("");
        },
      },
    );
  };

  return (
    <form
      className={estilosCategorias.formulario}
      onSubmit={enviar}
      noValidate
      aria-labelledby={idTitulo}
    >
      <h4 id={idTitulo} className={estilos.tituloSecao}>
        {textos.titulo}
      </h4>
      <Campo
        rotulo="Código (ticker)"
        dica="Como no Yahoo Finance: PETR4.SA, ^BVSP, USDBRL=X."
        value={codigo}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setCodigo(e.target.value)}
        erro={erros.codigo}
      />
      <Campo
        rotulo="Nome"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        erro={erros.nome}
      />
      <Seletor
        rotulo="Tipo"
        value={tipo}
        onChange={(e) => setTipo(e.target.value as TipoAtivo)}
        opcoes={TIPOS.map((t) => ({ valor: t, rotulo: ROTULOS_TIPO[t] }))}
      />
      {cheio ? <p className={estilosPainel.nota}>{textos.cheio}</p> : null}
      <ErroDaApi erro={criar.error} offline={offline} />
      <div className={estilosCategorias.acoesFolha}>
        <Botao type="submit" carregando={criar.isPending} disabled={offline || cheio}>
          {textos.botao}
        </Botao>
      </div>
    </form>
  );
}

function SecaoAtivos({
  escopo,
  titulo,
  descricao,
  vazio,
  ativos,
  editavel,
  codigosDaCasa,
  offline,
}: {
  readonly escopo: EscopoAtivo;
  readonly titulo: string;
  readonly descricao: string;
  readonly vazio: string;
  readonly ativos: readonly AtivoAcompanhado[];
  readonly editavel: boolean;
  readonly codigosDaCasa: ReadonlySet<string>;
  readonly offline: boolean;
}) {
  const idTitulo = useId();
  return (
    <section className={estilos.secaoFolha} aria-labelledby={idTitulo}>
      <h3 id={idTitulo} className={`${estilos.tituloSecao} ${estilos.tituloComIcone}`}>
        <Icone
          nome={escopo === "casa" ? "casa" : "pessoa"}
          tamanho={20}
          className={estilos.iconeTitulo}
        />
        {titulo}
      </h3>
      <p className={estilosPainel.nota}>{descricao}</p>
      {ativos.length === 0 ? (
        <p className={estilosPainel.nota}>{vazio}</p>
      ) : (
        <ul className={estilosCategorias.lista}>
          {ativos.map((a) => (
            <ItemAtivo
              key={a.id}
              ativo={a}
              editavel={editavel}
              tambemNaCasa={escopo === "pessoal" && codigosDaCasa.has(a.codigo)}
              offline={offline}
            />
          ))}
        </ul>
      )}
      {editavel ? (
        <NovoAtivo
          escopo={escopo}
          total={ativos.length}
          codigosDaCasa={codigosDaCasa}
          offline={offline}
        />
      ) : null}
    </section>
  );
}

function ItemFonte({
  fonte,
  editavel,
  offline,
}: {
  readonly fonte: FonteNoticia;
  readonly editavel: boolean;
  readonly offline: boolean;
}) {
  const atualizar = useAtualizarFonte();
  const remover = useRemoverFonte();
  const erro = atualizar.error ?? remover.error;
  return (
    <li className={`${estilosCategorias.item} ${estilos.itemEmpilhado}`}>
      <div className={estilosCategorias.info}>
        <span className={estilosCategorias.nome}>{fonte.nome}</span>
        <span className={estilosCategorias.motivo}>{fonte.url}</span>
        {!editavel && !fonte.ativa ? (
          <span className={estilosCategorias.selos}>
            <Selo tom="neutro">Pausada</Selo>
          </span>
        ) : null}
        <ErroDaApi erro={erro} offline={offline} />
      </div>
      {editavel ? (
        <div className={estilosCategorias.acoes}>
          <label className={estilos.alternar}>
            <input
              type="checkbox"
              checked={fonte.ativa}
              disabled={offline || atualizar.isPending}
              onChange={(e) =>
                atualizar.mutate({ fonteId: fonte.id, entrada: { ativa: e.target.checked } })
              }
            />
            Usar {fonte.nome}
          </label>
          <Botao
            variante="fantasma"
            className={estilosCategorias.botaoPerigo}
            disabled={offline}
            carregando={remover.isPending}
            onClick={() => remover.mutate({ fonteId: fonte.id })}
          >
            Remover {fonte.nome}
          </Botao>
        </div>
      ) : null}
    </li>
  );
}

function NovaFonte({ offline }: { readonly offline: boolean }) {
  const criar = useCriarFonte();
  const [nome, setNome] = useState("");
  const [url, setUrl] = useState("");
  const [erros, setErros] = useState<{ nome?: string; url?: string }>({});

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const eNome = validarNome(nome);
    const eUrl = validarUrlFeed(url);
    setErros({
      ...(eNome === null ? {} : { nome: eNome }),
      ...(eUrl === null ? {} : { url: eUrl }),
    });
    if (eNome !== null || eUrl !== null || offline) {
      return;
    }
    criar.mutate(
      { entrada: { nome: nome.trim(), url: url.trim() } },
      {
        onSuccess: () => {
          setNome("");
          setUrl("");
        },
      },
    );
  };

  return (
    <form className={estilosCategorias.formulario} onSubmit={enviar} noValidate>
      <h4 className={estilos.tituloSecao}>Adicionar fonte</h4>
      <Campo
        rotulo="Nome da fonte"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        erro={erros.nome}
      />
      <Campo
        rotulo="Endereço do feed (RSS ou Atom)"
        dica="Só endereços seguros (https). Só o título, o link e a data são guardados."
        type="url"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        erro={erros.url}
      />
      <ErroDaApi erro={criar.error} offline={offline} />
      <div className={estilosCategorias.acoesFolha}>
        <Botao type="submit" carregando={criar.isPending} disabled={offline}>
          Adicionar fonte
        </Botao>
      </div>
    </form>
  );
}

export function FolhaEditarLista({
  aberta,
  onFechar,
}: {
  readonly aberta: boolean;
  readonly onFechar: () => void;
}) {
  const offline = useOffline();
  // Sem `/eu` (ainda carregando ou com erro), a casa fica so leitura: o servidor decide.
  const admin = useEu().data?.papel === "admin";
  const ativos = useAtivos(aberta);
  const fontes = useFontesNoticias(aberta);
  const daCasa = useMemo(
    () => (ativos.data ?? []).filter((a) => a.escopo === "casa"),
    [ativos.data],
  );
  const minhas = useMemo(
    () => (ativos.data ?? []).filter((a) => a.escopo === "pessoal"),
    [ativos.data],
  );
  const codigosDaCasa = useMemo(() => new Set(daCasa.map((a) => a.codigo)), [daCasa]);
  return (
    <Folha
      aberta={aberta}
      onFechar={onFechar}
      titulo="Editar lista"
      descricao={
        offline
          ? "Sem conexão: as mudanças ficam pausadas até a rede voltar."
          : "Ativos e fontes de notícias que a coleta acompanha. Só os códigos e os endereços dos feeds saem do computador."
      }
    >
      {ativos.isError ? (
        <section className={estilos.secaoFolha} aria-labelledby="titulo-ativos-lista">
          <h3 id="titulo-ativos-lista" className={estilos.tituloSecao}>
            Ativos
          </h3>
          <ErroComRetentativa
            nivel={3}
            titulo="Não consegui carregar os ativos"
            mensagem={mensagemDeErro(ativos.error, offline)}
            tentando={ativos.isFetching}
            onTentarNovamente={() => void ativos.refetch()}
          />
        </section>
      ) : ativos.data === undefined ? (
        <section className={estilos.secaoFolha} aria-labelledby="titulo-ativos-lista">
          <h3 id="titulo-ativos-lista" className={estilos.tituloSecao}>
            Ativos
          </h3>
          <Carregando rotulo="Carregando os ativos" />
        </section>
      ) : (
        <>
          <SecaoAtivos
            escopo="pessoal"
            titulo="Minha lista"
            descricao={`Só você vê. Até ${LIMITE_PESSOAL} ativos, além dos da casa.`}
            vazio="Você ainda não tem ativos só seus. Adicione abaixo os que quer acompanhar além da lista da casa."
            ativos={minhas}
            editavel
            codigosDaCasa={codigosDaCasa}
            offline={offline}
          />
          <SecaoAtivos
            escopo="casa"
            titulo="Lista da casa"
            descricao={
              admin
                ? `Todos da casa veem; só quem administra muda. Até ${LIMITE_ATIVOS} ativos. O resumo do dia usa esta lista.`
                : "Todos da casa veem. Só quem administra o assistente muda esta lista."
            }
            vazio="A lista da casa está vazia."
            ativos={daCasa}
            editavel={admin}
            codigosDaCasa={codigosDaCasa}
            offline={offline}
          />
        </>
      )}

      <section className={estilos.secaoFolha} aria-labelledby="titulo-fontes-lista">
        <h3 id="titulo-fontes-lista" className={estilos.tituloSecao}>
          Fontes de notícias
        </h3>
        {admin ? null : (
          <p className={estilosPainel.nota}>
            Valem para toda a casa. Só quem administra o assistente muda as fontes.
          </p>
        )}
        {fontes.isError ? (
          <ErroComRetentativa
            nivel={3}
            titulo="Não consegui carregar as fontes"
            mensagem={mensagemDeErro(fontes.error, offline)}
            tentando={fontes.isFetching}
            onTentarNovamente={() => void fontes.refetch()}
          />
        ) : fontes.data === undefined ? (
          <Carregando rotulo="Carregando as fontes" />
        ) : fontes.data.length === 0 ? (
          <p className={estilosPainel.nota}>Nenhuma fonte cadastrada.</p>
        ) : (
          <ul className={estilosCategorias.lista}>
            {fontes.data.map((f) => (
              <ItemFonte key={f.id} fonte={f} editavel={admin} offline={offline} />
            ))}
          </ul>
        )}
        {admin ? <NovaFonte offline={offline} /> : null}
      </section>
    </Folha>
  );
}
