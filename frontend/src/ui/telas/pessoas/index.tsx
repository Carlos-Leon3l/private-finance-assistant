/**
 * Pessoas (RF-07/RF-08/RF-12), so para quem administra: convidar, convites pendentes,
 * papel, ativar/desativar e codigo de redefinicao de senha.
 *
 * - Membro nao ve o item no menu; pela URL ve "So administradores" e nenhuma consulta de
 *   admin e feita. Se o papel mudar com a tela aberta (403), a tela se recolhe do mesmo jeito.
 * - Codigos de convite/redefinicao: mostrados uma vez (CodigoUmaVez), so no estado da tela.
 * - Rebaixar e desativar pedem confirmacao; `ultimo_admin` vira mensagem clara na linha.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import {
  type CodigoCriado,
  type Convite,
  chaves,
  ehErroApi,
  type Pessoa,
  type UsuarioAtual,
} from "../../../nucleo";
import { formatarInstante } from "../../../nucleo/mercado";
import {
  descreverUltimoAcesso,
  nomeDaPessoa,
  ordenarPessoas,
  ROTULO_ESTADO,
  ROTULO_PAPEL,
} from "../../../nucleo/pessoas";
import { useAvisos } from "../../app/avisos";
import { useOffline } from "../../app/online";
import { Botao } from "../../componentes/Botao";
import { Cartao } from "../../componentes/Cartao";
import { Dialogo } from "../../componentes/Dialogo";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { Icone } from "../../componentes/Icone";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import {
  useAlterarPessoa,
  useConvites,
  useCriarConvite,
  useEu,
  useGerarRedefinicao,
  usePessoas,
  useRevogarConvite,
} from "../../hooks";
import { removerDadosDeAdmin } from "../../hooks/invalidar";
import { ehSoAdmin, mensagemDeErro } from "./apoio";
import { CodigoUmaVez } from "./CodigoUmaVez";
import estilos from "./Pessoas.module.css";

/** Papel mudou com a tela aberta: relê `/eu` e a tela passa a "So administradores". */
function useAoPerderAdmin(): (erro: unknown) => void {
  const qc = useQueryClient();
  return useCallback(
    (erro: unknown) => {
      if (ehSoAdmin(erro)) {
        void qc.invalidateQueries({ queryKey: chaves.eu() }).then(() => removerDadosDeAdmin(qc));
      }
    },
    [qc],
  );
}

function ErroEmLinha({ erro, offline }: { readonly erro: unknown; readonly offline: boolean }) {
  if (erro === null || erro === undefined) {
    return null;
  }
  return (
    <p className={estilos.erroLinha} role="alert">
      <Icone nome="alerta" tamanho={16} />
      <span>{mensagemDeErro(erro, offline)}</span>
    </p>
  );
}

function CarregandoLista({ rotulo }: { readonly rotulo: string }) {
  return (
    <div className={estilos.carregando} aria-busy="true">
      <span className="visualmente-oculto">{rotulo}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className={estilos.linhaSkeleton}>
          <Skeleton largura="45%" altura="1.1rem" />
          <Skeleton largura="25%" altura="1.1rem" />
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ convidar

function BlocoConvidar({ offline }: { readonly offline: boolean }) {
  const criar = useCriarConvite();
  const aoPerderAdmin = useAoPerderAdmin();
  const [gerado, setGerado] = useState<CodigoCriado | null>(null);
  const area = useRef<HTMLDivElement>(null);

  const gerar = () => {
    if (offline || criar.isPending) {
      return;
    }
    criar.mutate(
      {},
      {
        onSuccess: (dados) => {
          setGerado(dados);
          // O codigo fica so no estado desta tela, nao no cache de mutacoes.
          criar.reset();
        },
        onError: aoPerderAdmin,
      },
    );
  };

  const concluir = () => {
    setGerado(null);
    // Devolve o foco ao botao que gerou (o painel some).
    window.setTimeout(() => area.current?.querySelector("button")?.focus());
  };

  return (
    <Cartao titulo="Convidar alguém">
      <div ref={area} className={estilos.bloco}>
        {gerado === null ? (
          <>
            <p className={estilos.texto}>
              Gere um convite e envie o link para a pessoa. Ela escolhe o próprio usuário e senha,
              começa com as categorias padrão e não vê nada das suas finanças. O convite vale por 24
              horas e funciona uma vez só.
            </p>
            <div className={estilos.acoes}>
              <Botao
                icone={<Icone nome="pessoas" tamanho={18} />}
                carregando={criar.isPending}
                disabled={offline}
                onClick={gerar}
              >
                Gerar convite
              </Botao>
            </div>
            <ErroEmLinha erro={criar.error} offline={offline} />
          </>
        ) : (
          <CodigoUmaVez
            titulo="Convite pronto"
            instrucao="Envie o link por uma conversa sua com a pessoa; quem tiver o link pode criar a conta."
            codigo={gerado.codigo}
            link={gerado.link}
            expiraEm={gerado.expira_em}
            onConcluir={concluir}
          />
        )}
      </div>
    </Cartao>
  );
}

// ------------------------------------------------------------------ convites pendentes

function ItemConvite({
  convite,
  offline,
}: {
  readonly convite: Convite;
  readonly offline: boolean;
}) {
  const revogar = useRevogarConvite();
  const aoPerderAdmin = useAoPerderAdmin();
  const { mostrar } = useAvisos();
  const [confirmando, setConfirmando] = useState(false);
  const criado = formatarInstante(convite.criado_em);

  const confirmar = () => {
    revogar.mutate(
      { conviteId: convite.id },
      {
        onSuccess: () => {
          setConfirmando(false);
          mostrar("Convite revogado. O link deixou de funcionar.");
        },
        onError: (erro) => {
          setConfirmando(false);
          aoPerderAdmin(erro);
        },
      },
    );
  };

  return (
    <li className={estilos.item}>
      <div className={estilos.info}>
        <span className={estilos.nome}>Convite de {criado}</span>
        <span className={estilos.detalhe}>Vale até {formatarInstante(convite.expira_em)}</span>
        <ErroEmLinha erro={revogar.error} offline={offline} />
      </div>
      <div className={estilos.acoesItem}>
        <Botao
          variante="fantasma"
          className={estilos.botaoPerigo}
          disabled={offline}
          // O nome acessivel contem o rotulo visivel (WCAG 2.5.3) e diz qual convite.
          aria-label={`Revogar o convite de ${criado}`}
          onClick={() => setConfirmando(true)}
        >
          Revogar
        </Botao>
      </div>
      <Dialogo
        aberto={confirmando}
        titulo="Revogar este convite?"
        descricao="O link deixa de funcionar na hora. Se a pessoa ainda não criou a conta, gere um convite novo."
        rotuloConfirmar="Revogar convite"
        perigo
        confirmando={revogar.isPending}
        onConfirmar={confirmar}
        onCancelar={() => setConfirmando(false)}
      />
    </li>
  );
}

function BlocoConvites({ offline }: { readonly offline: boolean }) {
  const convites = useConvites();
  const aoPerderAdmin = useAoPerderAdmin();
  const erro = convites.error;
  useEffect(() => {
    if (erro !== null) {
      aoPerderAdmin(erro);
    }
  }, [erro, aoPerderAdmin]);

  let corpo: React.ReactNode;
  if (convites.isError) {
    corpo = (
      <ErroComRetentativa
        nivel={3}
        titulo="Não consegui carregar os convites"
        mensagem={mensagemDeErro(convites.error, offline)}
        tentando={convites.isFetching}
        onTentarNovamente={() => void convites.refetch()}
      />
    );
  } else if (convites.data === undefined) {
    corpo = <CarregandoLista rotulo="Carregando os convites" />;
  } else if (convites.data.length === 0) {
    corpo = (
      <p className={estilos.texto}>
        Nenhum convite pendente. Convites usados, revogados ou vencidos saem da lista.
      </p>
    );
  } else {
    corpo = (
      <ul className={estilos.lista}>
        {convites.data.map((c) => (
          <ItemConvite key={c.id} convite={c} offline={offline} />
        ))}
      </ul>
    );
  }
  return <Cartao titulo="Convites pendentes">{corpo}</Cartao>;
}

// ------------------------------------------------------------------ pessoas

type Confirmacao = "rebaixar" | "desativar" | null;

function textoConfirmacao(acao: Exclude<Confirmacao, null>, nome: string, ehVoce: boolean) {
  if (acao === "rebaixar") {
    return ehVoce
      ? {
          titulo: "Deixar de administrar?",
          descricao:
            "Você passa a ser membro: deixa de ver esta tela e de mudar a lista da casa e as fontes de notícias. Só outra pessoa administradora pode desfazer.",
          rotulo: "Tornar-me membro",
        }
      : {
          titulo: `Tornar ${nome} membro?`,
          descricao: `${nome} deixa de convidar pessoas, de ver esta tela e de mudar a lista da casa e as fontes de notícias.`,
          rotulo: "Tornar membro",
        };
  }
  return {
    titulo: `Desativar o acesso de ${nome}?`,
    descricao: `${nome} sai de todos os aparelhos na hora e não consegue mais entrar. Os dados ficam guardados, e você pode reativar depois.`,
    rotulo: "Desativar acesso",
  };
}

function ItemPessoa({
  pessoa,
  ehVoce,
  offline,
}: {
  readonly pessoa: Pessoa;
  readonly ehVoce: boolean;
  readonly offline: boolean;
}) {
  const alterar = useAlterarPessoa();
  const redefinir = useGerarRedefinicao();
  const aoPerderAdmin = useAoPerderAdmin();
  const { mostrar } = useAvisos();
  const [confirmacao, setConfirmacao] = useState<Confirmacao>(null);
  const [codigo, setCodigo] = useState<CodigoCriado | null>(null);
  const acoes = useRef<HTMLDivElement>(null);
  const nome = nomeDaPessoa(pessoa);
  const admin = pessoa.papel === "admin";
  const ativa = pessoa.estado !== "desativado";
  const erro = alterar.error ?? redefinir.error;

  const mudar = (entrada: { papel?: Pessoa["papel"]; estado?: "ativo" | "desativado" }) => {
    if (offline || alterar.isPending) {
      return;
    }
    redefinir.reset();
    alterar.mutate(
      { usuarioId: pessoa.id, entrada },
      {
        onSuccess: () => {
          setConfirmacao(null);
          if (entrada.papel === "admin") {
            mostrar(`${nome} agora administra o assistente.`);
          } else if (entrada.papel === "membro") {
            mostrar(ehVoce ? "Você agora é membro." : `${nome} agora é membro.`);
          } else if (entrada.estado === "desativado") {
            mostrar(`Acesso de ${nome} desativado. Todas as sessões foram encerradas.`);
          } else {
            mostrar(`Acesso de ${nome} reativado.`);
          }
        },
        onError: (e) => {
          setConfirmacao(null);
          aoPerderAdmin(e);
        },
      },
    );
  };

  const gerarCodigo = () => {
    if (offline || redefinir.isPending) {
      return;
    }
    alterar.reset();
    redefinir.mutate(
      { usuarioId: pessoa.id },
      {
        onSuccess: (dados) => {
          setCodigo(dados);
          redefinir.reset();
        },
        onError: aoPerderAdmin,
      },
    );
  };

  const concluir = () => {
    setCodigo(null);
    // O foco volta ao botao que gerou o codigo (o painel some).
    window.setTimeout(() =>
      acoes.current?.querySelector<HTMLButtonElement>('[data-acao="redefinir"]')?.focus(),
    );
  };

  const texto = confirmacao === null ? null : textoConfirmacao(confirmacao, nome, ehVoce);
  // Durante a animacao de saida o dialogo continua visivel: mantem o ultimo texto.
  const ultimoTexto = useRef(texto);
  if (texto !== null) {
    ultimoTexto.current = texto;
  }
  const textoDialogo = texto ?? ultimoTexto.current;
  // Nome acessivel = rotulo visivel + de quem (WCAG 2.5.3: o visivel esta contido no nome).
  const alvo = ehVoce ? "(você)" : nome;
  const rotulo = (visivel: string) => ({ "aria-label": `${visivel} ${alvo}` });

  return (
    <li className={estilos.itemPessoa}>
      <div className={estilos.linhaPessoa}>
        <div className={estilos.info}>
          <span className={estilos.nome}>
            {nome}
            {ehVoce ? <span className={estilos.voce}> (você)</span> : null}
          </span>
          <span className={estilos.detalhe}>
            Usuário <span translate="no">{pessoa.login}</span> ·{" "}
            {descreverUltimoAcesso(pessoa.ultimo_acesso_dia)}
          </span>
          <span className={estilos.selos}>
            <Selo tom="neutro" icone={admin ? "chave" : "pessoa"}>
              {ROTULO_PAPEL[pessoa.papel] ?? pessoa.papel}
            </Selo>
            {pessoa.estado === "ativo" ? null : (
              <Selo tom="alerta" icone={pessoa.estado === "desativado" ? "fechar" : "info"}>
                {ROTULO_ESTADO[pessoa.estado] ?? pessoa.estado}
              </Selo>
            )}
          </span>
        </div>
        <div ref={acoes} className={estilos.acoesItem}>
          {admin ? (
            <Botao
              variante="secundario"
              disabled={offline}
              onClick={() => setConfirmacao("rebaixar")}
              {...rotulo("Tornar membro")}
            >
              Tornar membro
            </Botao>
          ) : (
            <Botao
              variante="secundario"
              disabled={offline || !ativa}
              carregando={alterar.isPending && alterar.variables?.entrada.papel === "admin"}
              onClick={() => mudar({ papel: "admin" })}
              {...rotulo("Tornar administrador")}
            >
              Tornar administrador
            </Botao>
          )}
          {ehVoce ? null : ativa ? (
            <>
              <Botao
                variante="secundario"
                icone={<Icone nome="chave" tamanho={18} />}
                disabled={offline}
                carregando={redefinir.isPending}
                onClick={gerarCodigo}
                data-acao="redefinir"
                {...rotulo("Gerar código de redefinição")}
              >
                Gerar código de redefinição
              </Botao>
              <Botao
                variante="fantasma"
                className={estilos.botaoPerigo}
                disabled={offline}
                onClick={() => setConfirmacao("desativar")}
                {...rotulo("Desativar")}
              >
                Desativar
              </Botao>
            </>
          ) : (
            <Botao
              variante="secundario"
              disabled={offline}
              carregando={alterar.isPending}
              onClick={() => mudar({ estado: "ativo" })}
              {...rotulo("Reativar")}
            >
              Reativar
            </Botao>
          )}
        </div>
      </div>
      <ErroEmLinha erro={erro} offline={offline} />
      {codigo === null ? null : (
        <CodigoUmaVez
          titulo={`Código de redefinição para ${nome}`}
          instrucao={`Entregue a ${nome}: com ele, a pessoa cria uma senha nova e sai dos outros aparelhos. Vale por 30 minutos.`}
          codigo={codigo.codigo}
          link={codigo.link}
          expiraEm={codigo.expira_em}
          onConcluir={concluir}
        />
      )}
      <Dialogo
        aberto={texto !== null}
        titulo={textoDialogo?.titulo ?? ""}
        descricao={textoDialogo?.descricao ?? ""}
        rotuloConfirmar={textoDialogo?.rotulo ?? "Confirmar"}
        perigo
        confirmando={alterar.isPending}
        onConfirmar={() =>
          mudar(confirmacao === "rebaixar" ? { papel: "membro" } : { estado: "desativado" })
        }
        onCancelar={() => setConfirmacao(null)}
      />
    </li>
  );
}

function BlocoPessoas({ eu, offline }: { readonly eu: UsuarioAtual; readonly offline: boolean }) {
  const pessoas = usePessoas();
  const aoPerderAdmin = useAoPerderAdmin();
  const erro = pessoas.error;
  useEffect(() => {
    if (erro !== null) {
      aoPerderAdmin(erro);
    }
  }, [erro, aoPerderAdmin]);

  let corpo: React.ReactNode;
  if (pessoas.isError) {
    corpo = (
      <ErroComRetentativa
        nivel={3}
        titulo="Não consegui carregar as pessoas"
        mensagem={mensagemDeErro(pessoas.error, offline)}
        tentando={pessoas.isFetching}
        onTentarNovamente={() => void pessoas.refetch()}
      />
    );
  } else if (pessoas.data === undefined) {
    corpo = <CarregandoLista rotulo="Carregando as pessoas" />;
  } else {
    corpo = (
      <>
        {pessoas.data.length <= 1 ? (
          <p className={estilos.texto}>
            Por enquanto só você usa o assistente. Gere um convite acima para chamar mais alguém.
          </p>
        ) : null}
        <ul className={estilos.lista}>
          {ordenarPessoas(pessoas.data).map((p) => (
            <ItemPessoa key={p.id} pessoa={p} ehVoce={p.id === eu.id} offline={offline} />
          ))}
        </ul>
      </>
    );
  }
  return (
    <Cartao titulo="Pessoas da casa">
      <p className={estilos.texto}>
        Cada pessoa vê só as próprias finanças. Quem administra convida, muda papéis e gera códigos
        para quem esqueceu a senha.
      </p>
      {corpo}
    </Cartao>
  );
}

// ------------------------------------------------------------------ tela

function SoAdministradores() {
  const navegar = useNavigate();
  return (
    <EstadoVazio
      titulo="Só administradores"
      descricao="Esta tela é de quem administra o assistente. Para convidar alguém ou mudar um acesso, fale com essa pessoa."
      acao={{ rotulo: "Voltar ao painel", onClick: () => void navegar("/") }}
    />
  );
}

function Carregando() {
  return (
    <div aria-busy="true">
      <p role="status" className="visualmente-oculto">
        Carregando…
      </p>
      <Skeleton largura="100%" altura="10rem" forma="bloco" />
    </div>
  );
}

export default function Pessoas() {
  const eu = useEu();
  const offline = useOffline();
  useEffect(() => {
    const anterior = document.title;
    document.title = "Pessoas · Assistente financeiro";
    return () => {
      document.title = anterior;
    };
  }, []);

  let corpo: React.ReactNode;
  if (eu.isPending) {
    corpo = <Carregando />;
  } else if (eu.isError || eu.data === undefined) {
    corpo = (
      <ErroComRetentativa
        mensagem={ehErroApi(eu.error) ? eu.error.mensagem : "Tente de novo em instantes."}
        tentando={eu.isFetching}
        onTentarNovamente={() => void eu.refetch()}
      />
    );
  } else if (eu.data.papel !== "admin") {
    corpo = <SoAdministradores />;
  } else {
    corpo = (
      <>
        <BlocoConvidar offline={offline} />
        <BlocoConvites offline={offline} />
        <BlocoPessoas eu={eu.data} offline={offline} />
      </>
    );
  }

  return (
    <div className={estilos.pagina}>
      <header className={estilos.titulos}>
        <h1>Pessoas</h1>
        <p className={estilos.resumo}>Quem usa o assistente nesta casa e como cada um entra.</p>
      </header>
      {corpo}
    </div>
  );
}
