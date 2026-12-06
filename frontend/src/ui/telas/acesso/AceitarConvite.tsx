/**
 * Aceitar convite (RF-07/RF-12). O codigo vem do `#fragmento` do link e e apagado da barra
 * logo ao abrir. Sem codigo valido no link, a pessoa digita o que recebeu.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { type ErrosCampos, validarCadastro, validarCodigo } from "../../../nucleo";
import { limparEIr } from "../../app/sessao";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, CampoSenha } from "../../componentes/Campo";
import { useAceitarConvite } from "../../hooks";
import estilos from "./Acesso.module.css";
import {
  aoEnviar,
  ErroGeral,
  lerFalha,
  Moldura,
  useCodigoDoFragmento,
  useEspera,
  useFocoNoErro,
} from "./apoio";

export function AceitarConvite() {
  const doLink = useCodigoDoFragmento();
  const aceitar = useAceitarConvite();
  const navegar = useNavigate();
  const qc = useQueryClient();
  const espera = useEspera();
  const formulario = useRef<HTMLFormElement>(null);
  const [codigo, setCodigo] = useState(doLink ?? "");
  const [nome, setNome] = useState("");
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  useFocoNoErro(formulario, erros);

  const enviar = () => {
    if (aceitar.isPending || espera.restante > 0) {
      return;
    }
    const novos = validarCadastro({ codigo, nome, login, senha, confirmacao });
    setErros(novos);
    setGeral(undefined);
    const valido = validarCodigo(codigo);
    if (Object.keys(novos).length > 0 || !valido.ok) {
      return;
    }
    aceitar.mutate(
      { entrada: { codigo: valido.valor, login, nome, senha } },
      {
        onSuccess: () => limparEIr(qc, navegar, "/"),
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
    <Moldura
      titulo="Aceitar convite"
      descricao="Crie sua conta no assistente. Seus registros ficam só com você."
    >
      {doLink === null ? (
        <Aviso tom="alerta" anunciar={false}>
          O link não trouxe um código válido. Digite o código do convite que você recebeu.
        </Aviso>
      ) : null}
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Aceitar convite"
      >
        <Campo
          rotulo="Código do convite"
          name="one-time-code"
          autoComplete="one-time-code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="XXXX-XXXX-XXXX"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          erro={erros.codigo}
          required
        />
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
        <Botao type="submit" largo carregando={aceitar.isPending} disabled={espera.restante > 0}>
          Criar conta e entrar
        </Botao>
      </form>
    </Moldura>
  );
}
