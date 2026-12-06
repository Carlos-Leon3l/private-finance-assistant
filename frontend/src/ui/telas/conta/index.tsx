/**
 * Conta (RF-08/RF-12): nome, trocar a senha, sair e sair de todos os aparelhos.
 * Senhas so vivem no estado do formulario; nada vai para o armazenamento do navegador.
 */
import { useEffect, useRef, useState } from "react";
import {
  type ErrosCampos,
  ehErroApi,
  ehSessaoPerdida,
  MENSAGENS_CAMPO,
  type UsuarioAtual,
  validarCadastro,
  validarNome,
} from "../../../nucleo";
import { useAvisos } from "../../app/avisos";
import { useEncerrar, useSairDaConta } from "../../app/sessao";
import { Botao } from "../../componentes/Botao";
import { Campo, CampoSenha } from "../../componentes/Campo";
import { Cartao } from "../../componentes/Cartao";
import { Dialogo } from "../../componentes/Dialogo";
import { ErroComRetentativa } from "../../componentes/Estados";
import { Skeleton } from "../../componentes/Skeleton";
import { useAtualizarEu, useEu, useSairDeTodos, useTrocarSenha } from "../../hooks";
import { aoEnviar, ErroGeral, lerFalha, useEspera, useFocoNoErro } from "../acesso/apoio";
import estilos from "./Conta.module.css";

const PAPEL: Record<UsuarioAtual["papel"], string> = {
  admin: "Administra o assistente",
  membro: "Membro",
};

function BlocoDados({ eu }: { readonly eu: UsuarioAtual }) {
  const atualizar = useAtualizarEu();
  const { mostrar } = useAvisos();
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState(eu.nome ?? "");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  useFocoNoErro(formulario, erros);

  const enviar = () => {
    if (atualizar.isPending) {
      return;
    }
    const v = validarNome(nome);
    setGeral(undefined);
    if (!v.ok) {
      setErros({ nome: MENSAGENS_CAMPO[v.erro] });
      return;
    }
    setErros({});
    atualizar.mutate(
      { entrada: { nome: v.valor } },
      {
        onSuccess: (novo) => {
          setNome(novo.nome ?? "");
          mostrar("Nome salvo.");
        },
        onError: (erro) => {
          const falha = lerFalha(erro);
          setErros(falha.campos);
          setGeral(falha.geral);
        },
      },
    );
  };

  return (
    <Cartao titulo="Seus dados">
      <dl className={estilos.dados}>
        <dt>Usuário</dt>
        <dd>{eu.login}</dd>
        <dt>Papel</dt>
        <dd>{PAPEL[eu.papel] ?? eu.papel}</dd>
      </dl>
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Seu nome"
      >
        <Campo
          rotulo="Nome"
          name="name"
          autoComplete="name"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          erro={erros.nome}
          required
        />
        <ErroGeral mensagem={geral} restante={0} />
        <Botao type="submit" variante="secundario" carregando={atualizar.isPending}>
          Salvar nome
        </Botao>
      </form>
    </Cartao>
  );
}

function BlocoSenha({ eu }: { readonly eu: UsuarioAtual }) {
  const trocar = useTrocarSenha();
  const { mostrar } = useAvisos();
  const espera = useEspera();
  const formulario = useRef<HTMLFormElement>(null);
  const [atual, setAtual] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  useFocoNoErro(formulario, erros);

  const enviar = () => {
    if (trocar.isPending || espera.restante > 0) {
      return;
    }
    const novos = validarCadastro({ senha, confirmacao });
    // A regra "diferente do usuario" usa o login da sessao.
    const comLogin = validarCadastro({ login: eu.login, senha, confirmacao });
    if (comLogin.senha !== undefined) {
      novos.senha = comLogin.senha;
    }
    if (atual === "") {
      novos.senha_atual = MENSAGENS_CAMPO.obrigatorio;
    }
    setErros(novos);
    setGeral(undefined);
    if (Object.keys(novos).length > 0) {
      return;
    }
    trocar.mutate(
      { entrada: { senha_atual: atual, nova_senha: senha } },
      {
        onSuccess: () => {
          setAtual("");
          setSenha("");
          setConfirmacao("");
          mostrar("Senha trocada. Os outros aparelhos foram desconectados.");
        },
        onError: (erro) => {
          const falha = lerFalha(erro);
          setErros(falha.campos);
          setGeral(falha.geral);
          if (falha.espera !== undefined) {
            espera.iniciar(falha.espera);
          }
        },
      },
    );
  };

  return (
    <Cartao titulo="Trocar senha">
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Trocar senha"
      >
        {/* Ajuda o gerenciador de senhas a saber de qual conta e a senha nova. */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          value={eu.login}
          readOnly
          hidden
        />
        <CampoSenha
          rotulo="Senha atual"
          name="current-password"
          autoComplete="current-password"
          value={atual}
          onChange={(e) => setAtual(e.target.value)}
          erro={erros.senha_atual}
          required
        />
        <CampoSenha
          rotulo="Nova senha"
          name="new-password"
          autoComplete="new-password"
          dica="Pelo menos 10 caracteres e diferente do seu usuário. Os outros aparelhos serão desconectados."
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          required
        />
        <CampoSenha
          rotulo="Confirme a nova senha"
          name="confirm-password"
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
          required
        />
        <ErroGeral mensagem={geral} restante={espera.restante} />
        <Botao
          type="submit"
          variante="secundario"
          carregando={trocar.isPending}
          disabled={espera.restante > 0}
        >
          Trocar senha
        </Botao>
      </form>
    </Cartao>
  );
}

function BlocoSessoes() {
  const { sair, saindo } = useSairDaConta();
  const sairDeTodos = useSairDeTodos();
  const encerrar = useEncerrar();
  const { mostrar } = useAvisos();
  const [confirmando, setConfirmando] = useState(false);

  const confirmar = () => {
    sairDeTodos.mutate(
      {},
      {
        onSuccess: () => encerrar("/entrar"),
        onError: (erro) => {
          setConfirmando(false);
          if (ehSessaoPerdida(erro)) {
            encerrar("/entrar");
            return;
          }
          mostrar(
            ehErroApi(erro) ? erro.mensagem : "Não consegui desconectar agora. Tente de novo.",
            "erro",
          );
        },
      },
    );
  };

  return (
    <Cartao titulo="Aparelhos">
      <p className={estilos.texto}>
        Sair encerra a sessão só neste aparelho. Use “Sair de todos os aparelhos” se você entrou num
        aparelho que não é seu ou perdeu o celular.
      </p>
      <div className={estilos.acoes}>
        <Botao variante="secundario" carregando={saindo} onClick={sair}>
          Sair
        </Botao>
        <Botao variante="perigo" onClick={() => setConfirmando(true)}>
          Sair de todos os aparelhos
        </Botao>
      </div>
      <Dialogo
        aberto={confirmando}
        titulo="Sair de todos os aparelhos?"
        descricao="Todas as sessões serão encerradas, inclusive esta. Você precisará entrar de novo em cada aparelho."
        rotuloConfirmar="Sair de todos"
        perigo
        confirmando={sairDeTodos.isPending}
        onConfirmar={confirmar}
        onCancelar={() => setConfirmando(false)}
      />
    </Cartao>
  );
}

function Carregando() {
  return (
    <div aria-busy="true">
      <p role="status" className="visualmente-oculto">
        Carregando sua conta…
      </p>
      <Skeleton largura="100%" altura="12rem" forma="bloco" />
    </div>
  );
}

export default function Conta() {
  const eu = useEu();
  useEffect(() => {
    const anterior = document.title;
    document.title = "Conta · Assistente financeiro";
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
  } else {
    corpo = (
      <>
        <BlocoDados eu={eu.data} />
        <BlocoSenha eu={eu.data} />
      </>
    );
  }

  return (
    <div className={estilos.pagina}>
      <header className={estilos.titulos}>
        <h1>Conta</h1>
        <p className={estilos.resumo}>Seu nome, sua senha e os aparelhos conectados.</p>
      </header>
      {corpo}
      <BlocoSessoes />
    </div>
  );
}
