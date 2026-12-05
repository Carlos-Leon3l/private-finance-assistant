/**
 * Folha "Editar lista": ativos acompanhados e fontes de noticias. Validacao no cliente com a
 * mesma regra da API (ticker, nome, https); erros RFC 7807 viram texto amigavel por codigo.
 */
import { type FormEvent, useState } from "react";
import type { AtivoAcompanhado, FonteNoticia, TipoAtivo } from "../../../nucleo/api/endpoints";
import {
  LIMITE_ATIVOS,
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
  offline,
}: {
  readonly ativo: AtivoAcompanhado;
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
        </span>
        <ErroDaApi erro={erro} offline={offline} />
      </div>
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
    </li>
  );
}

function NovoAtivo({ total, offline }: { readonly total: number; readonly offline: boolean }) {
  const criar = useCriarAtivo();
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoAtivo>("acao");
  const [erros, setErros] = useState<{ codigo?: string; nome?: string }>({});
  const cheio = total >= LIMITE_ATIVOS;

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const eCodigo = validarTicker(codigo);
    const eNome = validarNome(nome);
    setErros({
      ...(eCodigo === null ? {} : { codigo: eCodigo }),
      ...(eNome === null ? {} : { nome: eNome }),
    });
    if (eCodigo !== null || eNome !== null || offline || cheio) {
      return;
    }
    criar.mutate(
      { entrada: { codigo: normalizarTicker(codigo), nome: nome.trim(), tipo } },
      {
        onSuccess: () => {
          setCodigo("");
          setNome("");
        },
      },
    );
  };

  return (
    <form className={estilosCategorias.formulario} onSubmit={enviar} noValidate>
      <h4 className={estilos.tituloSecao}>Adicionar ativo</h4>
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
      {cheio ? (
        <p className={estilosPainel.nota}>
          A lista já tem {LIMITE_ATIVOS} ativos, o máximo. Remova um para incluir outro.
        </p>
      ) : null}
      <ErroDaApi erro={criar.error} offline={offline} />
      <div className={estilosCategorias.acoesFolha}>
        <Botao type="submit" carregando={criar.isPending} disabled={offline || cheio}>
          Adicionar ativo
        </Botao>
      </div>
    </form>
  );
}

function ItemFonte({
  fonte,
  offline,
}: {
  readonly fonte: FonteNoticia;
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
        <ErroDaApi erro={erro} offline={offline} />
      </div>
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
  const ativos = useAtivos(aberta);
  const fontes = useFontesNoticias(aberta);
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
      <section className={estilos.secaoFolha} aria-labelledby="titulo-ativos-lista">
        <h3 id="titulo-ativos-lista" className={estilos.tituloSecao}>
          Ativos
        </h3>
        {ativos.isError ? (
          <ErroComRetentativa
            nivel={3}
            titulo="Não consegui carregar os ativos"
            mensagem={mensagemDeErro(ativos.error, offline)}
            tentando={ativos.isFetching}
            onTentarNovamente={() => void ativos.refetch()}
          />
        ) : ativos.data === undefined ? (
          <Carregando rotulo="Carregando os ativos" />
        ) : ativos.data.length === 0 ? (
          <p className={estilosPainel.nota}>Nenhum ativo na lista.</p>
        ) : (
          <ul className={estilosCategorias.lista}>
            {ativos.data.map((a) => (
              <ItemAtivo key={a.id} ativo={a} offline={offline} />
            ))}
          </ul>
        )}
        <NovoAtivo total={ativos.data?.length ?? 0} offline={offline} />
      </section>

      <section className={estilos.secaoFolha} aria-labelledby="titulo-fontes-lista">
        <h3 id="titulo-fontes-lista" className={estilos.tituloSecao}>
          Fontes de notícias
        </h3>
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
              <ItemFonte key={f.id} fonte={f} offline={offline} />
            ))}
          </ul>
        )}
        <NovaFonte offline={offline} />
      </section>
    </Folha>
  );
}
