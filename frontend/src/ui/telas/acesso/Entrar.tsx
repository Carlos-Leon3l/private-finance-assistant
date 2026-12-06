/**
 * Entrar (RF-05/RF-12). Erro unico para usuario ou senha errados; no 429, contagem
 * regressiva vinda do `Retry-After`. Depois de entrar, vai para `?volta=` (so caminho
 * interno; qualquer outra coisa vira "/"). Instalacao sem admin leva ao primeiro acesso.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { type ErrosCampos, ehErroApi, MENSAGENS_CAMPO, voltaSegura } from "../../../nucleo";
import { limparEIr } from "../../app/sessao";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, CampoSenha } from "../../componentes/Campo";
import { useEntrar, useEstadoAcesso } from "../../hooks";
import estilos from "./Acesso.module.css";
import { aoEnviar, ErroGeral, lerFalha, Moldura, useEspera, useFocoNoErro } from "./apoio";

export function Entrar() {
  const estado = useEstadoAcesso();
  const [parametros] = useSearchParams();
  const pedido = parametros.get("volta");
  const volta = voltaSegura(pedido);
  const navegar = useNavigate();
  const qc = useQueryClient();
  const entrar = useEntrar();
  const espera = useEspera();
  const formulario = useRef<HTMLFormElement>(null);
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  useFocoNoErro(formulario, erros);

  if (estado.data?.configurado === false) {
    return <Navigate to="/primeiro-acesso" replace />;
  }

  const enviar = () => {
    if (entrar.isPending || espera.restante > 0) {
      return;
    }
    const novos: ErrosCampos = {};
    if (login.trim() === "") {
      novos.login = MENSAGENS_CAMPO.obrigatorio;
    }
    if (senha === "") {
      novos.senha = MENSAGENS_CAMPO.obrigatorio;
    }
    setErros(novos);
    setGeral(undefined);
    if (Object.keys(novos).length > 0) {
      return;
    }
    entrar.mutate(
      { entrada: { login, senha } },
      {
        onSuccess: () => limparEIr(qc, navegar, volta),
        onError: (erro) => {
          const falha = lerFalha(erro);
          setGeral(falha.geral ?? Object.values(falha.campos)[0]);
          setSenha("");
          if (falha.espera !== undefined) {
            espera.iniciar(falha.espera);
          }
        },
      },
    );
  };

  return (
    <Moldura
      titulo="Entrar"
      rodape={
        <>
          <p>Esqueceu a senha? Peça a quem administra o assistente um código de redefinição.</p>
          <p>Recebeu um convite? Abra o link do convite para criar sua conta.</p>
        </>
      }
    >
      {estado.isError ? (
        <div role="alert">
          <Aviso tom="alerta" anunciar={false}>
            <p>
              {ehErroApi(estado.error)
                ? estado.error.mensagem
                : "Não consegui falar com o assistente. Tente de novo."}
            </p>
            <Botao
              variante="secundario"
              carregando={estado.isFetching}
              onClick={() => void estado.refetch()}
            >
              Tentar de novo
            </Botao>
          </Aviso>
        </div>
      ) : null}
      {pedido !== null && volta !== "/" ? (
        <Aviso tom="info" anunciar={false}>
          Sua sessão terminou. Entre de novo para continuar de onde parou.
        </Aviso>
      ) : null}
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Entrar"
      >
        <Campo
          rotulo="Usuário"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={login}
          onChange={(e) => setLogin(e.target.value)}
          erro={erros.login}
          required
        />
        <CampoSenha
          rotulo="Senha"
          name="password"
          autoComplete="current-password"
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erros.senha}
          required
        />
        <ErroGeral mensagem={geral} restante={espera.restante} />
        <Botao type="submit" largo carregando={entrar.isPending} disabled={espera.restante > 0}>
          Entrar
        </Botao>
      </form>
    </Moldura>
  );
}
