/**
 * Prancha de estilo (RF-01, so em dev: /estilo). Mostra tipografia, paletas dos 3 temas,
 * todos os componentes em todos os estados e os 2 graficos com valores FALSOS.
 * Gate humano: o usuario aprova esta pagina antes das telas.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatarCentavos, proximoTema, ROTULOS_TEMA, type TemaEfetivo } from "../../../nucleo";
import { Aviso, BannerOffline } from "../../componentes/Aviso";
import { Botao, type VarianteBotao } from "../../componentes/Botao";
import { Campo, Seletor } from "../../componentes/Campo";
import { Cartao } from "../../componentes/Cartao";
import { CartaoMetrica } from "../../componentes/CartaoMetrica";
import { Dialogo } from "../../componentes/Dialogo";
import { ErroComRetentativa, EstadoVazio } from "../../componentes/Estados";
import { Folha } from "../../componentes/Folha";
import { Icone } from "../../componentes/Icone";
import { Selo } from "../../componentes/Selo";
import { Skeleton } from "../../componentes/Skeleton";
import { BarrasHorizontais } from "../../graficos/BarrasHorizontais";
import { BarrasMensais } from "../../graficos/BarrasMensais";
import { useAvisos } from "../avisos";
import { IndicadorSaude } from "../IndicadorSaude";
import { SeletorTema } from "../SeletorTema";
import { useTema } from "../tema";
import { COLUNA_VALORES, EVOLUCAO_MENSAL, GASTOS_POR_CATEGORIA } from "./exemplos";
import estilos from "./Prancha.module.css";

const TEMAS_LADO_A_LADO: readonly TemaEfetivo[] = ["claro", "escuro", "bege"];

const TOKENS_BASE = [
  ["fundo", "Fundo"],
  ["superficie-1", "Superfície 1"],
  ["superficie-2", "Superfície 2"],
  ["superficie-3", "Superfície 3"],
  ["borda-forte", "Borda de controle"],
  ["texto", "Texto"],
  ["texto-suave", "Texto suave"],
  ["acento", "Acento"],
  ["foco", "Foco"],
] as const;

const TOKENS_SIGNIFICADO = [
  ["entrada", "Entrada"],
  ["saida", "Saída"],
  ["alerta", "Alerta"],
  ["grafico-entrada", "Gráfico: entrada"],
  ["grafico-saida", "Gráfico: saída"],
] as const;

const SERIES = Array.from({ length: 8 }, (_, i) => `serie-${i + 1}`);

function Secao({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  return (
    <section className={estilos.secao} aria-labelledby={id}>
      <h2 id={id} className={estilos.tituloSecao}>
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** Le o valor real do token no elemento (mostra o hex de cada tema). */
function Amostra({ token, nome }: { token: string; nome: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [hex, setHex] = useState("");
  useEffect(() => {
    if (ref.current !== null) {
      setHex(getComputedStyle(ref.current).getPropertyValue(`--cor-${token}`).trim());
    }
  }, [token]);
  return (
    <li className={estilos.amostra}>
      <span
        ref={ref}
        className={estilos.cor}
        style={{ background: `var(--cor-${token})` }}
        aria-hidden="true"
      />
      <span className={estilos.nomeCor}>{nome}</span>
      <span className={`${estilos.hex} numero`}>{hex || `--cor-${token}`}</span>
    </li>
  );
}

function PainelTema({ tema }: { tema: TemaEfetivo }) {
  return (
    <div className={estilos.painelTema} data-tema={tema}>
      <h3 className={estilos.nomeTema}>{ROTULOS_TEMA[tema]}</h3>
      <p className={estilos.provaTexto}>
        Saldo do mês <strong className="numero">{formatarCentavos(74_560)}</strong>
      </p>
      <ul className={estilos.listaCores}>
        {TOKENS_BASE.map(([t, n]) => (
          <Amostra key={t} token={t} nome={n} />
        ))}
      </ul>
      <ul className={estilos.listaCores}>
        {TOKENS_SIGNIFICADO.map(([t, n]) => (
          <Amostra key={t} token={t} nome={n} />
        ))}
      </ul>
      <ul className={estilos.series} aria-label={`Séries de gráfico do tema ${tema}`}>
        {SERIES.map((s, i) => (
          <li key={s}>
            <span className={estilos.serie} style={{ background: `var(--cor-${s})` }} />
            <span className="numero">{i + 1}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const VARIANTES: ReadonlyArray<[VarianteBotao, string]> = [
  ["primario", "Salvar alterações"],
  ["secundario", "Ver transações"],
  ["perigo", "Excluir regra"],
  ["fantasma", "Limpar filtros"],
];

export default function Prancha() {
  const { tema, efetivo, definirTema } = useTema();
  const { mostrar } = useAvisos();
  const [folhaAberta, setFolhaAberta] = useState(false);
  const [dialogoAberto, setDialogoAberto] = useState(false);
  const [offline, setOffline] = useState(false);
  const [tentando, setTentando] = useState(false);

  useEffect(() => {
    if (!tentando) {
      return undefined;
    }
    const t = window.setTimeout(() => setTentando(false), 1500);
    return () => window.clearTimeout(t);
  }, [tentando]);

  return (
    <div className={estilos.prancha}>
      <header className={estilos.abertura}>
        <p className={estilos.sobretitulo}>Prancha de estilo · só em desenvolvimento</p>
        <h1 className={estilos.tituloPrancha}>Sóbrio por fora, painel por dentro</h1>
        <p className={estilos.manifesto}>
          Papel e tinta: superfícies quentes, texto quase preto e hierarquia feita de tamanho e
          peso, não de cor. A cor só aparece quando significa algo: <em>entrada</em>, <em>saída</em>{" "}
          e <em>alerta</em> (sempre com ícone e texto juntos). Os números são os protagonistas:
          grandes, em serifa e com algarismos de largura fixa, para que valores fiquem alinhados
          coluna abaixo.
        </p>
        <p className={estilos.manifesto}>
          <strong>Fontes.</strong> Newsreader (serifa editorial feita para tela) nos títulos e nos
          valores; Atkinson Hyperlegible Next (do Braille Institute, desenhada para não confundir
          0/O, 1/l/I, 5/S) no texto. As duas são servidas pelo próprio site e têm algarismos
          tabulares. <strong>Escuro</strong> é grafite quente em camadas de luminosidade, sem azul e
          sem brilho; <strong>bege</strong> corta a luz azul para a noite.
        </p>
        <div className={estilos.controlesTema}>
          <Botao
            variante="secundario"
            icone={<Icone nome="tema" tamanho={18} />}
            onClick={() => definirTema(proximoTema(tema))}
          >
            Alternar tema
          </Botao>
          <p className={estilos.temaAtual} aria-live="polite">
            Tema: <strong>{ROTULOS_TEMA[tema]}</strong>
            {tema === "sistema" ? ` (agora ${ROTULOS_TEMA[efetivo].toLowerCase()})` : ""}
          </p>
        </div>
      </header>

      <Secao id="prancha-tipografia" titulo="Tipografia">
        <div className={estilos.tipos}>
          <div className={estilos.escala}>
            <p className={estilos.rotuloEscala}>Título de tela · Newsreader 600</p>
            <p className={estilos.amostraH1}>Novembro, até agora</p>
            <p className={estilos.rotuloEscala}>Título de cartão · Newsreader 600</p>
            <p className={estilos.amostraH2}>Gastos por categoria</p>
            <p className={estilos.rotuloEscala}>Texto · Atkinson Hyperlegible Next 400</p>
            <p>
              Você gastou menos com mercado do que em outubro. A conta de luz ainda não entrou neste
              extrato — ação, atenção, órgão, pão, sessão.
            </p>
            <p className={estilos.rotuloEscala}>Nota · 14 px</p>
            <p className={estilos.nota}>Extrato de 15/10/2026 a 14/11/2026 (mês parcial).</p>
          </div>
          <div className={estilos.numeros}>
            <p className={estilos.rotuloEscala}>Número-herói · Newsreader 500</p>
            <p className={`${estilos.heroi} numero`}>{formatarCentavos(1_248_035)}</p>
            <p className={estilos.rotuloEscala}>Coluna tabular (alinhada à direita)</p>
            <ul className={estilos.colunaNumeros}>
              {COLUNA_VALORES.map((v) => (
                <li key={v} className="numero">
                  {formatarCentavos(v)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Secao>

      <Secao id="prancha-paleta" titulo="Paleta dos três temas">
        <p className={estilos.explica}>
          Cada painel aplica o próprio tema, independente do tema da página. Contraste AA de todos
          os pares, bege sem azul e escuro sem preto puro são verificados por teste.
        </p>
        <div className={estilos.temas}>
          {TEMAS_LADO_A_LADO.map((t) => (
            <PainelTema key={t} tema={t} />
          ))}
        </div>
      </Secao>

      <Secao id="prancha-metricas" titulo="Cartões de métrica">
        <div className={estilos.grade}>
          <CartaoMetrica
            heroi
            rotulo="Saldo do mês"
            centavos={74_560}
            variacao={{ texto: "R$ 312,40 a mais que outubro", direcao: "sobe", tom: "entrada" }}
          />
          <CartaoMetrica
            rotulo="Entradas"
            centavos={715_000}
            variacao={{ texto: "igual a outubro", direcao: "neutro", tom: "neutra" }}
          />
          <CartaoMetrica
            rotulo="Saídas"
            centavos={640_075}
            variacao={{ texto: "14% a mais que outubro", direcao: "sobe", tom: "saida" }}
          />
          <CartaoMetrica
            rotulo="Saldo de junho"
            centavos={-29_455}
            selo={<Selo tom="saida">No vermelho</Selo>}
          />
          <CartaoMetrica rotulo="Saldo do mês (carregando)" centavos={0} carregando />
        </div>
      </Secao>

      <Secao id="prancha-graficos" titulo="Gráficos (valores falsos)">
        <div className={estilos.graficos}>
          <Cartao>
            <BarrasHorizontais
              titulo="Gastos por categoria"
              descricao="Novembro de 2026 · maiores primeiro"
              itens={GASTOS_POR_CATEGORIA}
              rotuloColuna="Gasto"
            />
          </Cartao>
          <Cartao>
            <BarrasMensais
              titulo="Entradas e saídas por mês"
              descricao="Agosto sem extrato importado; novembro ainda parcial."
              meses={EVOLUCAO_MENSAL}
            />
          </Cartao>
        </div>
      </Secao>

      <Secao id="prancha-botoes" titulo="Botões">
        <div className={estilos.tabelaEstados}>
          {VARIANTES.map(([v, rotulo]) => (
            <div key={v} className={estilos.linhaEstados}>
              <span className={estilos.rotuloEscala}>{v}</span>
              <Botao variante={v}>{rotulo}</Botao>
              <Botao variante={v} carregando>
                {rotulo}
              </Botao>
              <Botao variante={v} disabled>
                {rotulo}
              </Botao>
            </div>
          ))}
        </div>
        <p className={estilos.nota}>
          Normal · carregando (desabilitado, sem duplo clique) · desabilitado
        </p>
      </Secao>

      <Secao id="prancha-selos" titulo="Selos e indicador de saúde">
        <div className={estilos.linhaLivre}>
          <Selo tom="saida">No vermelho</Selo>
          <Selo tom="entrada">Sobrou dinheiro</Selo>
          <Selo tom="alerta">Mês parcial</Selo>
          <Selo tom="neutro">Neutra</Selo>
        </div>
        <div className={estilos.linhaLivre}>
          <IndicadorSaude ia="desconhecida" pendentes={0} estado="carregando" />
          <IndicadorSaude ia="pronta" pendentes={0} estado="ok" />
          <IndicadorSaude ia="pronta" pendentes={3} estado="ok" />
          <IndicadorSaude ia="offline" pendentes={12} estado="ok" />
          <IndicadorSaude ia="desconhecida" pendentes={0} estado="erro" />
        </div>
      </Secao>

      <Secao id="prancha-campos" titulo="Campos">
        <div className={estilos.grade}>
          <Campo rotulo="Descrição" placeholder="Ex.: mercado do bairro" />
          <Campo
            rotulo="Valor"
            inputMode="decimal"
            defaultValue="1.234,56"
            dica="Use vírgula para os centavos."
          />
          <Campo
            rotulo="Data"
            defaultValue="31/02/2026"
            erro="Essa data não existe. Confira o dia e o mês."
          />
          <Campo rotulo="Banco" defaultValue="Definido pelo extrato" disabled />
          <Seletor
            rotulo="Categoria"
            opcoes={GASTOS_POR_CATEGORIA.map((c) => ({ valor: c.chave, rotulo: c.rotulo }))}
          />
          <Seletor
            rotulo="Perfil (desabilitado)"
            disabled
            opcoes={[{ valor: "a", rotulo: "Padrão" }]}
          />
        </div>
        <div className={estilos.seletorTema}>
          <SeletorTema />
        </div>
      </Secao>

      <Secao id="prancha-estados" titulo="Estados">
        <div className={estilos.grade}>
          <EstadoVazio
            nivel={3}
            titulo="Importe seu primeiro extrato"
            descricao="Com um extrato, o painel mostra entradas, saídas e para onde foi o dinheiro."
            acao={{ rotulo: "Importar extrato", onClick: () => undefined }}
          />
          <ErroComRetentativa
            nivel={3}
            mensagem="O assistente não respondeu. Confira se ele está aberto e tente de novo."
            tentando={tentando}
            onTentarNovamente={() => setTentando(true)}
          />
          <div className={estilos.pilha} aria-busy="true">
            <span className="visualmente-oculto">Carregando lista</span>
            {[0, 1, 2].map((i) => (
              <div key={i} className={estilos.linhaSkeleton}>
                <Skeleton forma="circulo" largura="40px" altura="40px" />
                <div className={estilos.pilhaSkeleton}>
                  <Skeleton largura="70%" altura="1rem" />
                  <Skeleton largura="40%" altura="0.875rem" />
                </div>
                <Skeleton largura="5rem" altura="1rem" />
              </div>
            ))}
          </div>
        </div>
        <div className={estilos.pilha}>
          <Aviso tom="sucesso">Categoria salva. A lista já foi atualizada.</Aviso>
          <Aviso tom="alerta">
            Parte do extrato ficou para revisão: 4 transações sem categoria.
          </Aviso>
          <Aviso tom="erro">Não deu para salvar. Nada foi alterado; tente de novo.</Aviso>
          <Aviso tom="info" onFechar={() => undefined}>
            Novembro ainda está em aberto: os totais mudam até o fim do mês.
          </Aviso>
        </div>
      </Secao>

      <Secao id="prancha-camadas" titulo="Folha, diálogo, aviso flutuante e offline">
        <div className={estilos.linhaLivre}>
          <Botao variante="secundario" onClick={() => setFolhaAberta(true)}>
            Abrir folha
          </Botao>
          <Botao variante="perigo" onClick={() => setDialogoAberto(true)}>
            Excluir regra…
          </Botao>
          <Botao
            variante="secundario"
            onClick={() => mostrar("Extrato importado: 128 transações.")}
          >
            Mostrar aviso
          </Botao>
          <Botao variante="fantasma" onClick={() => setOffline((o) => !o)}>
            {offline ? "Voltar a ficar online" : "Simular offline"}
          </Botao>
        </div>
        <p className={estilos.nota}>
          Abra e feche a folha e o diálogo para ver o movimento: a folha sobe de baixo no celular
          (desliza da direita no PC) e o diálogo surge com escala suave; ao fechar, os dois saem
          mais depressa do que entraram, sem aceitar clique, e o foco volta ao botão.
        </p>
        <BannerOffline offline={offline} />
      </Secao>

      <Secao id="prancha-movimento" titulo="Movimento e menu">
        <ul className={estilos.listaNotas}>
          <li>
            <strong>Janelas.</strong> Entrada de 420 ms com desaceleração longa; saída de 260 ms
            acelerando para fora. Nada de quique.
          </li>
          <li>
            <strong>Páginas.</strong> Ao trocar de destino, só a área de conteúdo esmaece e sobe de
            leve (View Transitions); navegação e cabeçalho ficam parados. Navegadores sem suporte
            trocam a página sem animação.
          </li>
          <li>
            <strong>Menu retrátil.</strong> No PC (a partir de 1024 px), o botão “Recolher menu” no
            pé da barra lateral deixa só os ícones; passar o mouse ou focar um ícone mostra o nome.
            A escolha fica salva neste navegador.
          </li>
          <li>
            <strong>Movimento reduzido.</strong> Com “reduzir movimento” ligado no sistema, tudo
            aparece e some na hora.
          </li>
        </ul>
      </Secao>

      <Folha
        aberta={folhaAberta}
        onFechar={() => setFolhaAberta(false)}
        titulo="Corrigir categoria"
        descricao="Mercado do bairro · 12/11/2026 · R$ 84,90"
        rodape={
          <>
            <Botao variante="fantasma" onClick={() => setFolhaAberta(false)}>
              Cancelar
            </Botao>
            <Botao onClick={() => setFolhaAberta(false)}>Salvar categoria</Botao>
          </>
        }
      >
        <div className={estilos.pilha}>
          <Seletor
            rotulo="Categoria"
            opcoes={GASTOS_POR_CATEGORIA.map((c) => ({ valor: c.chave, rotulo: c.rotulo }))}
          />
          <p className={estilos.nota}>
            No celular a folha sobe de baixo; no PC vira um painel à direita. Esc fecha.
          </p>
        </div>
      </Folha>

      <Dialogo
        aberto={dialogoAberto}
        perigo
        titulo="Excluir a regra “Mercado”?"
        descricao="As transações já classificadas continuam como estão. Isso não pode ser desfeito."
        rotuloConfirmar="Excluir regra"
        onConfirmar={() => setDialogoAberto(false)}
        onCancelar={() => setDialogoAberto(false)}
      />
    </div>
  );
}
