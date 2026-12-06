/**
 * Redefinir senha (RF-08/RF-12) com o codigo gerado por quem administra. O codigo vem do
 * `#fragmento` (apagado ao abrir) ou e digitado. Depois, todas as sessoes acabam e a
 * pessoa entra de novo com a senha nova.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { type ErrosCampos, validarCadastro, validarCodigo } from "../../../nucleo";
import { Aviso } from "../../componentes/Aviso";
import { Botao } from "../../componentes/Botao";
import { Campo, CampoSenha } from "../../componentes/Campo";
import { useUsarRedefinicao } from "../../hooks";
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

export function Redefinir() {
  const doLink = useCodigoDoFragmento();
  const usar = useUsarRedefinicao();
  const qc = useQueryClient();
  const espera = useEspera();
  const formulario = useRef<HTMLFormElement>(null);
  const [codigo, setCodigo] = useState(doLink ?? "");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erros, setErros] = useState<ErrosCampos>({});
  const [geral, setGeral] = useState<string | undefined>();
  // Estado proprio: limpar o cache tambem limpa as mutacoes.
  const [redefinida, setRedefinida] = useState(false);
  useFocoNoErro(formulario, erros);

  if (redefinida) {
    return (
      <Moldura
        titulo="Senha redefinida"
        descricao="Pronto. Por segurança, todos os aparelhos foram desconectados."
      >
        <Link className={estilos.link} to="/entrar" replace>
          Entrar com a senha nova
        </Link>
      </Moldura>
    );
  }

  const enviar = () => {
    if (usar.isPending || espera.restante > 0) {
      return;
    }
    const novos = validarCadastro({ codigo, senha, confirmacao });
    setErros(novos);
    setGeral(undefined);
    const valido = validarCodigo(codigo);
    if (Object.keys(novos).length > 0 || !valido.ok) {
      return;
    }
    usar.mutate(
      { entrada: { codigo: valido.valor, nova_senha: senha } },
      {
        // A sessao deste navegador (se havia) foi encerrada: nada do cache vale mais.
        onSuccess: () => {
          qc.clear();
          setSenha("");
          setConfirmacao("");
          setRedefinida(true);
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
    <Moldura
      titulo="Redefinir senha"
      descricao="Use o código que quem administra o assistente gerou para você. Ele vale por 30 minutos."
    >
      {doLink === null ? (
        <Aviso tom="alerta" anunciar={false}>
          O link não trouxe um código válido. Digite o código que você recebeu.
        </Aviso>
      ) : null}
      <form
        ref={formulario}
        className={estilos.formulario}
        noValidate
        onSubmit={aoEnviar(enviar)}
        aria-label="Redefinir senha"
      >
        <Campo
          rotulo="Código de redefinição"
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
        <CampoSenha
          rotulo="Nova senha"
          name="new-password"
          autoComplete="new-password"
          dica="Pelo menos 10 caracteres e diferente do seu usuário."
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
        <Botao type="submit" largo carregando={usar.isPending} disabled={espera.restante > 0}>
          Salvar nova senha
        </Botao>
      </form>
    </Moldura>
  );
}
