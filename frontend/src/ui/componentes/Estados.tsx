import type { ReactNode } from "react";
import { Botao } from "./Botao";
import estilos from "./Estados.module.css";
import { Icone } from "./Icone";

export interface AcaoEstado {
  readonly rotulo: string;
  readonly onClick: () => void;
}

export interface PropsEstadoVazio {
  readonly titulo: string;
  readonly descricao?: string;
  /** Acao clara para sair do vazio (ex.: "Importar extrato"). */
  readonly acao?: AcaoEstado;
  readonly nivel?: 2 | 3;
  readonly children?: ReactNode;
}

export function EstadoVazio({ titulo, descricao, acao, nivel = 2, children }: PropsEstadoVazio) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  return (
    <div className={estilos.estado}>
      <span className={estilos.icone}>
        <Icone nome="vazio" tamanho={28} />
      </span>
      <Titulo className={estilos.titulo}>{titulo}</Titulo>
      {descricao === undefined ? null : <p className={estilos.descricao}>{descricao}</p>}
      {children}
      {acao === undefined ? null : <Botao onClick={acao.onClick}>{acao.rotulo}</Botao>}
    </div>
  );
}

export interface PropsErroComRetentativa {
  readonly titulo?: string;
  /** O que aconteceu e o que fazer, em linguagem do usuario. */
  readonly mensagem: string;
  readonly onTentarNovamente: () => void;
  /** Nova tentativa em andamento. */
  readonly tentando?: boolean;
  readonly nivel?: 2 | 3;
}

export function ErroComRetentativa({
  titulo = "Não consegui carregar",
  mensagem,
  onTentarNovamente,
  tentando = false,
  nivel = 2,
}: PropsErroComRetentativa) {
  const Titulo = nivel === 2 ? "h2" : "h3";
  return (
    <div className={`${estilos.estado} ${estilos.erro}`} role="alert">
      <span className={`${estilos.icone} ${estilos.iconeErro}`}>
        <Icone nome="alerta" tamanho={28} />
      </span>
      <Titulo className={estilos.titulo}>{titulo}</Titulo>
      <p className={estilos.descricao}>{mensagem}</p>
      <Botao
        variante="secundario"
        carregando={tentando}
        onClick={onTentarNovamente}
        icone={<Icone nome="repetir" tamanho={18} />}
      >
        Tentar novamente
      </Botao>
    </div>
  );
}
