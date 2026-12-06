import {
  type FocusEvent,
  type KeyboardEvent,
  Suspense,
  type SyntheticEvent,
  useId,
  useRef,
  useState,
} from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import type { UsuarioAtual } from "../../nucleo";
import { Aviso, BannerOffline } from "../componentes/Aviso";
import { Botao } from "../componentes/Botao";
import { Folha } from "../componentes/Folha";
import { Icone, type NomeIcone } from "../componentes/Icone";
import { transicaoDePaginaDisponivel } from "../componentes/presenca";
import { useEu } from "../hooks";
import { AvisosDaCasca } from "./avisos";
import estilos from "./Casca.module.css";
import { direcaoEntre, marcarDirecaoPagina } from "./direcaoPagina";
import { IndicadorSaude, type PropsIndicadorSaude } from "./IndicadorSaude";
import { useMenu } from "./menu";
import { useOffline } from "./online";
import { useAtualizacaoPwa } from "./pwa";
import { SeletorTema } from "./SeletorTema";
import { SituacaoLateral } from "./SituacaoLateral";
import { useSairDaConta } from "./sessao";
import { useParaRevisar } from "./situacao";
import { useTema } from "./tema";

export const DESTINOS: ReadonlyArray<{
  readonly caminho: string;
  readonly rotulo: string;
  readonly icone: NomeIcone;
}> = [
  { caminho: "/", rotulo: "Painel", icone: "painel" },
  { caminho: "/transacoes", rotulo: "Transações", icone: "transacoes" },
  { caminho: "/mercado", rotulo: "Mercado", icone: "mercado" },
  { caminho: "/importar", rotulo: "Importar", icone: "importar" },
  { caminho: "/categorias", rotulo: "Categorias", icone: "categorias" },
];

function CarregandoTela() {
  return (
    <p role="status" className={estilos.carregando}>
      Carregando…
    </p>
  );
}

/** Nome para o menu; `undefined` enquanto `/eu` nao chegou (ou veio algo inesperado). */
export function nomeDoUsuario(eu: UsuarioAtual | undefined): string | undefined {
  if (eu === undefined || eu === null || typeof eu !== "object") {
    return undefined;
  }
  if (typeof eu.nome === "string" && eu.nome.trim() !== "") {
    return eu.nome;
  }
  return typeof eu.login === "string" && eu.login !== "" ? eu.login : undefined;
}

export interface PropsCasca {
  readonly saude: PropsIndicadorSaude;
}

/**
 * Layout (RF-02): barra inferior no celular (< 768 px), trilho lateral (768-1023 px) e
 * barra lateral com rotulos (>= 1024 px). Telas carregam sob demanda dentro do <main>.
 *
 * No PC a lateral pode ser recolhida a so icones (preferencia salva; `data-menu` no <html>);
 * recolhida, o rotulo de cada destino vira uma dica ao passar o mouse ou focar, e continua
 * sendo o nome acessivel do link. Trocar de pagina usa View Transitions quando disponivel.
 */
export function Casca({ saude }: PropsCasca) {
  const offline = useOffline();
  const atualizacao = useAtualizacaoPwa();
  const conteudoRef = useRef<HTMLElement>(null);
  const dispensarAtualizacao = () => {
    atualizacao.dispensar();
    conteudoRef.current?.focus();
  };
  const [temaAberto, setTemaAberto] = useState(false);
  const [contaAberta, setContaAberta] = useState(false);
  const eu = useEu();
  const nome = nomeDoUsuario(eu.data);
  // So quem administra ve o atalho de Pessoas (o servidor tambem recusa membro com 403).
  const admin = eu.data?.papel === "admin";
  const { sair, saindo } = useSairDaConta();
  const { salvo } = useTema();
  const { recolhido, alternarMenu } = useMenu();
  const paraRevisar = useParaRevisar();
  const idDestinos = useId();
  const transicao = transicaoDePaginaDisponivel();
  const { pathname } = useLocation();
  const caminhos = DESTINOS.map((d) => d.caminho);
  // Esc esconde a dica do item atual (WCAG 1.4.13); ela volta no proximo hover/foco em outro.
  const [dicaOculta, setDicaOculta] = useState(false);
  const itemDaDica = useRef<Element | null>(null);
  const aoTeclar = (evento: KeyboardEvent<HTMLElement>) => {
    if (evento.key === "Escape" && recolhido) {
      itemDaDica.current = (evento.target as Element).closest("a, button");
      setDicaOculta(true);
    }
  };
  const aoEntrar = (evento: SyntheticEvent<HTMLElement>) => {
    const item = (evento.target as Element).closest("a, button");
    if (dicaOculta && item !== itemDaDica.current) {
      itemDaDica.current = null;
      setDicaOculta(false);
    }
  };
  const limparDica = () => {
    if (dicaOculta) {
      itemDaDica.current = null;
      setDicaOculta(false);
    }
  };
  const aoDesfocar = (evento: FocusEvent<HTMLElement>) => {
    const proximo = evento.relatedTarget as Node | null;
    if (dicaOculta && (proximo === null || !evento.currentTarget.contains(proximo))) {
      limparDica();
    }
  };
  return (
    <div className={estilos.casca}>
      <a className={estilos.pular} href="#conteudo">
        Pular para o conteúdo
      </a>

      <header className={`${estilos.cabecalho} transicao-cabecalho`}>
        <p className={estilos.marca}>
          <span className={estilos.marcaNome}>Assistente</span>
          <span className={estilos.marcaSub}>financeiro</span>
        </p>
        <div className={estilos.ferramentas}>
          <IndicadorSaude {...saude} />
          <button
            type="button"
            className={estilos.botaoTema}
            aria-haspopup="dialog"
            onClick={() => setTemaAberto(true)}
          >
            <Icone nome="tema" tamanho={20} />
            <span className={estilos.rotuloBotaoTema}>Tema</span>
          </button>
          <button
            type="button"
            className={estilos.botaoTema}
            aria-haspopup="dialog"
            // O nome visivel (so no PC) esta contido no rotulo acessivel.
            aria-label={nome === undefined ? "Conta" : `Conta de ${nome}`}
            onClick={() => setContaAberta(true)}
          >
            <Icone nome="pessoa" tamanho={20} />
            <span className={`${estilos.rotuloBotaoTema} ${estilos.nomeUsuario}`}>
              {nome ?? "Conta"}
            </span>
          </button>
        </div>
      </header>

      <Folha
        aberta={contaAberta}
        onFechar={() => setContaAberta(false)}
        titulo="Sua conta"
        {...(nome === undefined ? {} : { descricao: `Você entrou como ${nome}.` })}
      >
        <div className={estilos.menuConta}>
          <Link className={estilos.linkConta} to="/conta" onClick={() => setContaAberta(false)}>
            <Icone nome="pessoa" tamanho={20} />
            Conta
          </Link>
          {admin ? (
            <Link className={estilos.linkConta} to="/pessoas" onClick={() => setContaAberta(false)}>
              <Icone nome="pessoas" tamanho={20} />
              Pessoas
            </Link>
          ) : null}
          <Botao
            variante="secundario"
            carregando={saindo}
            onClick={sair}
            icone={<Icone nome="sair" tamanho={18} />}
          >
            Sair
          </Botao>
        </div>
      </Folha>

      <Folha
        aberta={temaAberto}
        onFechar={() => setTemaAberto(false)}
        titulo="Aparência"
        descricao={
          salvo
            ? "A escolha fica salva neste navegador."
            : "Este navegador não deixa salvar preferências: a escolha vale só nesta visita."
        }
      >
        <SeletorTema />
      </Folha>

      <nav
        className={`${estilos.navegacao} transicao-navegacao`}
        aria-label="Principal"
        data-dica={dicaOculta && recolhido ? "oculta" : undefined}
        onKeyDown={aoTeclar}
        onFocus={aoEntrar}
        onBlur={aoDesfocar}
        onPointerOver={aoEntrar}
        onPointerLeave={limparDica}
      >
        <ul id={idDestinos} className={estilos.destinos}>
          {DESTINOS.map((d) => (
            <li key={d.caminho}>
              <NavLink
                to={d.caminho}
                end={d.caminho === "/"}
                viewTransition={transicao}
                onClick={() => marcarDirecaoPagina(direcaoEntre(caminhos, pathname, d.caminho))}
                className={({ isActive }) =>
                  `${estilos.destino} ${isActive ? estilos.destinoAtivo : ""}`
                }
              >
                <Icone nome={d.icone} tamanho={22} />
                <span className={estilos.rotuloDestino}>{d.rotulo}</span>
                {d.caminho === "/transacoes" && paraRevisar > 0 ? (
                  <>
                    <span className={estilos.contador} aria-hidden="true">
                      {paraRevisar}
                    </span>
                    <span className="visualmente-oculto">{`, ${paraRevisar} para revisar`}</span>
                  </>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
        <SituacaoLateral saude={saude} recolhido={recolhido} offline={offline} />
        <button
          type="button"
          className={estilos.alternarMenu}
          aria-expanded={!recolhido}
          aria-controls={idDestinos}
          onClick={alternarMenu}
        >
          <Icone nome={recolhido ? "expandirMenu" : "recolherMenu"} tamanho={22} />
          {/* Nome fixo; o estado vem so de aria-expanded (e do icone). */}
          <span className={estilos.rotuloDestino}>Menu lateral</span>
        </button>
      </nav>

      <div className={estilos.coluna}>
        <BannerOffline offline={offline} />
        <div role="status">
          {atualizacao.visivel ? (
            <div className={estilos.caixaAtualizacao}>
              <Aviso tom="info" anunciar={false} onFechar={dispensarAtualizacao}>
                <div className={estilos.bannerAtualizacao}>
                  <span>Nova versão disponível. Atualize para carregar as melhorias.</span>
                  <Botao variante="primario" onClick={atualizacao.atualizar}>
                    Atualizar agora
                  </Botao>
                </div>
              </Aviso>
            </div>
          ) : null}
        </div>
        <main
          ref={conteudoRef}
          id="conteudo"
          tabIndex={-1}
          className={`${estilos.conteudo} transicao-pagina`}
        >
          <Suspense fallback={<CarregandoTela />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <AvisosDaCasca />
    </div>
  );
}
