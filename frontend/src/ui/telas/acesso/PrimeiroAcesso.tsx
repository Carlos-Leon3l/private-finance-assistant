/**
 * Primeiro acesso (RF-03): cria a conta de quem administra. So vale no proprio PC
 * (loopback); fora dele a tela so orienta. Ja configurado leva a Entrar.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { type ErrosCampos, ehEnderecoLocal, validarCadastro } from "../../../nucleo";
import { limparEIr } from "../../app/sessao";
import { Botao } from "../../componentes/Botao";
import { Campo, CampoSenha } from "../../componentes/Campo";
import { useEstadoAcesso, usePrimeiroAdmin } from "../../hooks";
import estilos from "./Acesso.module.css";
import { aoEnviar, ErroGeral, lerFalha, Moldura, useEspera, useFocoNoErro } from "./apoio";

export interface PropsPrimeiroAcesso {
  /** Host da pagina (padrao: o atual). Injetavel para teste. */
  readonly host?: string;
}

function SoNoComputador() {
  return (
    <Moldura
      titulo="Configure pelo próprio computador"
      descricao="Por segurança, a primeira configuração só pode ser feita no computador onde o assistente está instalado."
    >
      <p>
        Nele, abra o assistente pelo endereço <span className={estilos.endereco}>127.0.0.1</span> e
        crie a conta de quem administra. Depois disso, você entra por aqui normalmente.
      </p>
    </Moldura>
  );
}

export function PrimeiroAcesso({ host = window.location.hostname }: PropsPrimeiroAcesso) {
  const estado = useEstadoAcesso();
  const criar = usePrimeiroAdmin();
  const navegar = useNavigate();
  const qc = useQueryClient();
  const espera = useEspera();
  const formulario = useRef<HTMLFormElement>(null);
  const [nome, setNome] = useState("");
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  const [soLocal, setSoLocal] = useState(false);
  const [jaConfigurado, setJaConfigurado] = useState(false);
  useFocoNoErro(formulario, erros);

  if (estado.data?.configurado === true && !criar.isSuccess) {
    return <Navigate to="/entrar" replace />;
  }
  if (soLocal || !ehEnderecoLocal(host)) {
    return <SoNoComputador />;
  }

  const enviar = () => {
    if (criar.isPending || espera.restante > 0) {
      return;
    }
    const novos = validarCadastro({ nome, login, senha, confirmacao });
    setErros(novos);
    setGeral(undefined);
    if (Object.keys(novos).length > 0) {
      return;
    }
    criar.mutate(
      { entrada: { nome, login, senha } },
      {
        onSuccess: () => limparEIr(qc, navegar, "/"),
        onError: (erro) => {
          const falha = lerFalha(erro);
          if (falha.codigo === "primeiro_acesso_so_local") {
            setSoLocal(true);
            return;
          }
          setJaConfigurado(falha.codigo === "ja_configurado");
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
    <Moldura
      titulo="Primeiro acesso"
      descricao="Crie a conta de quem administra o assistente. Os registros que já existem ficam nesta conta."
      rodape={
        jaConfigurado ? (
          <p>
            <Link className={estilos.link} to="/entrar" replace>
              Ir para Entrar
            </Link>
          </p>
        ) : undefined
      }
    >
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Primeiro acesso"
      >
        <Campo
          rotulo="Seu nome"
          name="name"
          autoComplete="name"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          erro={erros.nome}
          required
        />
        <Campo
          rotulo="Usuário"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          dica="De 3 a 32 caracteres: letras sem acento, números, ponto, hífen ou sublinhado."
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          erro={erros.login}
          required
        />
        <CampoSenha
          rotulo="Senha"
          name="new-password"
          autoComplete="new-password"
          dica="Pelo menos 10 caracteres. Uma frase fácil de lembrar funciona bem."
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          required
        />
        <CampoSenha
          rotulo="Confirme a senha"
          name="confirm-password"
          autoComplete="new-password"
          value={confirmacao}
          onChange={(e) => setConfirmacao(e.target.value)}
          erro={erros.confirmacao}
          required
        />
        <ErroGeral mensagem={geral} restante={espera.restante} />
        <Botao type="submit" largo carregando={criar.isPending} disabled={espera.restante > 0}>
          Criar conta e entrar
        </Botao>
      </form>
    </Moldura>
  );
}
