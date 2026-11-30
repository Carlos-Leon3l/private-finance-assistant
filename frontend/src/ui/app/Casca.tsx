import { Suspense, useId, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { BannerOffline } from "../componentes/Aviso";
import { Folha } from "../componentes/Folha";
import { Icone, type NomeIcone } from "../componentes/Icone";
import { transicaoDePaginaDisponivel } from "../componentes/presenca";
import { AvisosDaCasca } from "./avisos";
import estilos from "./Casca.module.css";
import { IndicadorSaude, type PropsIndicadorSaude } from "./IndicadorSaude";
import { useMenu } from "./menu";
import { useOffline } from "./online";
import { SeletorTema } from "./SeletorTema";
import { useTema } from "./tema";

export const DESTINOS: ReadonlyArray<{
  readonly caminho: string;
  readonly rotulo: string;
  readonly icone: NomeIcone;
}> = [
  { caminho: "/", rotulo: "Painel", icone: "painel" },
  { caminho: "/transacoes", rotulo: "Transações", icone: "transacoes" },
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
  const [temaAberto, setTemaAberto] = useState(false);
  const { salvo } = useTema();
  const { recolhido, alternarMenu } = useMenu();
  const idDestinos = useId();
  const transicao = transicaoDePaginaDisponivel();
  const rotuloMenu = recolhido ? "Expandir menu" : "Recolher menu";
  return (
    <div className={estilos.casca}>
      <a className={estilos.pular} href="#conteudo">
        Pular para o conteúdo
      </a>

      <header className={estilos.cabecalho}>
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
        </div>
      </header>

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

      <nav className={estilos.navegacao} aria-label="Principal">
        <ul id={idDestinos} className={estilos.destinos}>
          {DESTINOS.map((d) => (
            <li key={d.caminho}>
              <NavLink
                to={d.caminho}
                end={d.caminho === "/"}
                viewTransition={transicao}
                className={({ isActive }) =>
                  `${estilos.destino} ${isActive ? estilos.destinoAtivo : ""}`
                }
              >
                <Icone nome={d.icone} tamanho={22} />
                <span className={estilos.rotuloDestino}>{d.rotulo}</span>
              </NavLink>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={estilos.alternarMenu}
          aria-expanded={!recolhido}
          aria-controls={idDestinos}
          onClick={alternarMenu}
        >
          <Icone nome={recolhido ? "expandirMenu" : "recolherMenu"} tamanho={22} />
          <span className={estilos.rotuloDestino}>{rotuloMenu}</span>
        </button>
      </nav>

      <div className={estilos.coluna}>
        <BannerOffline offline={offline} />
        <main id="conteudo" tabIndex={-1} className={`${estilos.conteudo} transicao-pagina`}>
          <Suspense fallback={<CarregandoTela />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <AvisosDaCasca />
    </div>
  );
}
