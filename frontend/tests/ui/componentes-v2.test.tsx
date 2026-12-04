import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BarraProgresso,
  BotaoCalendario,
  CartaoMetrica,
  ChipsFiltro,
  Sparkline,
} from "../../src/ui/componentes";
import { BarrasHorizontais, BarrasMensais, type MesGrafico } from "../../src/ui/graficos";
import { violacoesAxe } from "./axe";

const MESES: readonly MesGrafico[] = [
  {
    chave: "2026-09",
    rotulo: "set",
    rotuloCompleto: "setembro de 2026",
    valores: { entradas: 500_000, saidas: 420_000, saldo: 80_000 },
  },
  { chave: "2026-10", rotulo: "out", rotuloCompleto: "outubro de 2026", valores: null },
  {
    chave: "2026-11",
    rotulo: "nov",
    rotuloCompleto: "novembro de 2026",
    valores: { entradas: 300_000, saidas: 350_000, saldo: -50_000 },
    nota: "parcial",
  },
];

beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Componentes v2";
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
});

describe("CartaoMetrica v2", () => {
  it("variacao tem texto para leitor de tela (nao so cor) e complemento", () => {
    render(
      <CartaoMetrica
        rotulo="Saídas"
        centavos={640_075}
        marca="var(--cor-grafico-saida)"
        tendencia={[1, 3, 2, 5]}
        variacao={{
          texto: "14%",
          direcao: "sobe",
          tom: "saida",
          complemento: "vs período anterior",
        }}
      />,
    );
    expect(screen.getByText("R$ 6.400,75")).toBeTruthy();
    expect(screen.getByText("Subiu:", { exact: false })).toBeTruthy();
    expect(screen.getByText("14%")).toBeTruthy();
    expect(screen.getByText("vs período anterior")).toBeTruthy();
  });

  it("tem sparkline decorativa so com serie", () => {
    const { container, rerender } = render(
      <CartaoMetrica rotulo="A" centavos={1} tendencia={[1, 2]} />,
    );
    expect(container.querySelector('svg[aria-hidden="true"] polyline')).not.toBeNull();
    rerender(<CartaoMetrica rotulo="A" centavos={1} />);
    expect(container.querySelector("polyline")).toBeNull();
  });

  it("nao se aplica: traco, motivo em texto, sem variacao nem sparkline", () => {
    const { container } = render(
      <CartaoMetrica
        rotulo="Entradas"
        centavos={999}
        tendencia={[1, 2]}
        variacao={{ texto: "1%", direcao: "sobe", tom: "entrada" }}
        naoSeAplica="Não se aplica ao filtro de categoria"
      />,
    );
    expect(screen.getByText("Não se aplica ao filtro de categoria")).toBeTruthy();
    expect(screen.queryByText("R$ 9,99")).toBeNull();
    expect(screen.getByText("sem valor")).toBeTruthy();
    expect(screen.queryByText("1%")).toBeNull();
    expect(container.querySelector("polyline")).toBeNull();
  });

  it("nao aceita mais `heroi` (tipo) e valor negativo vai em saida", () => {
    render(<CartaoMetrica rotulo="Saldo" centavos={-100} />);
    expect(screen.getByText("-R$ 1,00").className).toContain("valorSaida");
  });
});

describe("Sparkline", () => {
  it("1 ponto: so o circulo; vazio: nada; com descricao vira imagem", () => {
    const { container, rerender } = render(<Sparkline valores={[5]} />);
    expect(container.querySelector("polyline")).toBeNull();
    expect(container.querySelector("circle")).not.toBeNull();
    rerender(<Sparkline valores={[]} />);
    expect(container.querySelector("svg")).toBeNull();
    rerender(<Sparkline valores={[1, 2]} descricao="Tendência de alta" />);
    expect(screen.getByRole("img", { name: "Tendência de alta" })).toBeTruthy();
  });
});

describe("ChipsFiltro", () => {
  it("sem filtros nao renderiza; remover e limpar chamam os callbacks", () => {
    const onRemover = vi.fn();
    const onLimpar = vi.fn();
    const { container, rerender } = render(
      <ChipsFiltro chips={[]} onRemover={onRemover} onLimpar={onLimpar} />,
    );
    expect(container.textContent).toBe("");
    rerender(
      <ChipsFiltro
        chips={[
          { chave: "categoria", rotulo: "Categoria", valor: "Mercado" },
          { chave: "mes", rotulo: "Mês", valor: "outubro de 2026" },
        ]}
        onRemover={onRemover}
        onLimpar={onLimpar}
      />,
    );
    expect(screen.getByText("Filtrando por")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro de mês: outubro de 2026" }));
    expect(onRemover).toHaveBeenCalledWith("mes");
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(onLimpar).toHaveBeenCalledOnce();
  });
});

describe("BarraProgresso", () => {
  it.each([
    ["ok", "dentro da meta"],
    ["atencao", "atenção"],
    ["estourou", "passou da meta"],
  ] as const)("tom %s tem texto proprio no valor acessivel", (tom, texto) => {
    render(<BarraProgresso rotulo="Mercado" fracao={1.4} tom={tom} textoPercentual="140%" />);
    const barra = screen.getByRole("progressbar", { name: "Mercado" });
    expect(barra.getAttribute("aria-valuetext")).toBe(`140% da meta, ${texto}`);
    expect(barra.getAttribute("aria-valuenow")).toBe("100");
  });

  it("com onAlternar vira botao com aria-pressed", () => {
    const onAlternar = vi.fn();
    render(
      <BarraProgresso
        rotulo="Lazer"
        fracao={0.4}
        tom="ok"
        textoPercentual="40%"
        textoDireita="restam R$ 315"
        pressionado
        onAlternar={onAlternar}
      />,
    );
    const botao = screen.getByRole("button", { name: /Lazer: 40% da meta, dentro da meta/ });
    expect(botao.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(botao);
    expect(onAlternar).toHaveBeenCalledOnce();
  });
});

describe("BotaoCalendario", () => {
  const props = { de: "2026-09-01", ate: "2026-11-30", min: "2024-12-01", max: "2026-11-30" };

  function abrir(onAplicar = vi.fn(), extras = {}) {
    render(<BotaoCalendario {...props} onAplicar={onAplicar} {...extras} />);
    const gatilho = screen.getByRole("button", { name: "Escolher período" });
    fireEvent.click(gatilho);
    return { gatilho, onAplicar };
  }

  it("abre com os campos preenchidos, aria-expanded e foco em 'De'", () => {
    const { gatilho } = abrir();
    expect(gatilho.getAttribute("aria-expanded")).toBe("true");
    const dialogo = screen.getByRole("dialog", { name: "Escolher período" });
    const de = within(dialogo).getByLabelText("De") as HTMLInputElement;
    expect(de.value).toBe("2026-09-01");
    expect(de.min).toBe("2024-12-01");
    expect(de.max).toBe("2026-11-30");
    expect(document.activeElement).toBe(de);
  });

  it("Esc fecha e devolve o foco ao botao", () => {
    const { gatilho } = abrir();
    fireEvent.keyDown(screen.getByLabelText("De"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(gatilho.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(gatilho);
  });

  it("clique fora fecha; clique dentro nao", () => {
    abrir();
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("valida fim antes do inicio, 24 meses e min/max (mensagem em alerta)", () => {
    const { onAplicar } = abrir();
    const de = screen.getByLabelText("De");
    const ate = screen.getByLabelText("Até");
    const aplicar = screen.getByRole("button", { name: "Aplicar" });

    fireEvent.change(de, { target: { value: "2026-11-10" } });
    fireEvent.change(ate, { target: { value: "2026-11-01" } });
    fireEvent.click(aplicar);
    expect(screen.getByRole("alert").textContent).toBe("A data final é anterior à inicial.");
    expect(de.getAttribute("aria-invalid")).toBe("true");

    fireEvent.change(de, { target: { value: "2024-12-01" } });
    fireEvent.change(ate, { target: { value: "2026-12-02" } });
    fireEvent.click(aplicar);
    expect(screen.getByRole("alert").textContent).toBe("Escolha no máximo 24 meses.");

    fireEvent.change(de, { target: { value: "2024-01-01" } });
    fireEvent.change(ate, { target: { value: "2024-02-01" } });
    fireEvent.click(aplicar);
    expect(screen.getByRole("alert").textContent).toBe("Há extratos de 01/12/2024 a 30/11/2026.");

    fireEvent.change(de, { target: { value: "" } });
    fireEvent.click(aplicar);
    expect(screen.getByRole("alert").textContent).toBe("Preencha as duas datas.");
    expect(onAplicar).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("periodo valido: chama onAplicar, fecha e devolve o foco", () => {
    const { gatilho, onAplicar } = abrir();
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-10-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onAplicar).toHaveBeenCalledWith("2026-10-01", "2026-11-30");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("atalho aplica na hora; Cancelar fecha sem aplicar", () => {
    const { onAplicar } = abrir(vi.fn(), {
      atalhos: [{ rotulo: "Ano passado", de: "2025-01-01", ate: "2025-12-31" }],
    });
    fireEvent.click(screen.getByRole("button", { name: "Ano passado" }));
    expect(onAplicar).toHaveBeenCalledWith("2025-01-01", "2025-12-31");

    fireEvent.click(screen.getByRole("button", { name: "Escolher período" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onAplicar).toHaveBeenCalledOnce();
  });

  it("sem violacoes de acessibilidade (aberto, com erro)", async () => {
    abrir(vi.fn(), { atalhos: [{ rotulo: "Este ano", de: "2026-01-01", ate: "2026-11-30" }] });
    fireEvent.change(screen.getByLabelText("Até"), { target: { value: "2020-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(await violacoesAxe()).toEqual([]);
  });
});

function MensaisControlado({ onAlternar }: { onAlternar?: (c: string) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  return (
    <BarrasMensais
      titulo="Evolução"
      meses={MESES}
      meta={400_000}
      selecionado={sel}
      onAlternar={(c) => {
        onAlternar?.(c);
        setSel((a) => (a === c ? null : c));
      }}
    />
  );
}

describe("BarrasMensais v2", () => {
  it("cada mes e um botao com aria-pressed; so um fica na ordem de Tab", () => {
    render(<MensaisControlado />);
    const botoes = screen.getAllByRole("button");
    expect(botoes).toHaveLength(3);
    expect(botoes.map((b) => b.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(botoes[0]?.getAttribute("aria-label")).toBe(
      "setembro de 2026: entradas R$ 5.000,00, saídas R$ 4.200,00, saldo R$ 800,00",
    );
    expect(botoes[1]?.getAttribute("aria-disabled")).toBe("true");
    expect(botoes[2]?.getAttribute("aria-label")).toContain("(parcial)");
  });

  it("clique e Enter/Espaco alternam; leitor de tela recebe o anuncio", () => {
    const onAlternar = vi.fn();
    render(<MensaisControlado onAlternar={onAlternar} />);
    const [set] = screen.getAllByRole("button");
    fireEvent.click(set as Element);
    expect(onAlternar).toHaveBeenLastCalledWith("2026-09");
    expect(screen.getAllByRole("button")[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Filtrando por setembro de 2026");

    fireEvent.keyDown(screen.getAllByRole("button")[0] as Element, { key: "Enter" });
    expect(screen.getAllByRole("button")[0]?.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("status").textContent).toBe("Filtro de setembro de 2026 removido");

    fireEvent.keyDown(screen.getAllByRole("button")[0] as Element, { key: " " });
    expect(screen.getAllByRole("button")[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(onAlternar).toHaveBeenCalledTimes(3);
  });

  it("setas movem o foco (para nos extremos) e o mes sem extrato nao alterna", () => {
    const onAlternar = vi.fn();
    render(<MensaisControlado onAlternar={onAlternar} />);
    const botoes = screen.getAllByRole("button");
    (botoes[0] as HTMLElement).focus();
    fireEvent.keyDown(botoes[0] as Element, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(botoes[0]);
    fireEvent.keyDown(botoes[0] as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(botoes[1]);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("tabindex"))).toEqual([
      "-1",
      "0",
      "-1",
    ]);
    fireEvent.keyDown(botoes[1] as Element, { key: "End" });
    expect(document.activeElement).toBe(botoes[2]);
    fireEvent.keyDown(botoes[2] as Element, { key: "Home" });
    expect(document.activeElement).toBe(botoes[0]);
    fireEvent.click(botoes[1] as Element);
    expect(onAlternar).not.toHaveBeenCalled();
  });

  it("selecionado esmaece os outros; desenha saldo e meta; tabela ganha coluna Saldo", () => {
    const { container } = render(
      <BarrasMensais
        titulo="Evolução"
        meses={MESES}
        meta={400_000}
        selecionado="2026-09"
        onAlternar={() => undefined}
      />,
    );
    const grupos = [...container.querySelectorAll("g[data-mes]")];
    const opacidades = grupos.map((g) => g.querySelector("g[opacity]")?.getAttribute("opacity"));
    expect(opacidades).toEqual(["1", "0.55", "0.55"]);
    expect(container.querySelectorAll("polyline")).toHaveLength(0); // saldo: 1o e 3o separados pela lacuna
    expect(container.querySelectorAll("circle")).toHaveLength(2);
    expect(container.textContent).toContain("meta R$ 4 mil/mês");
    expect(screen.getByRole("list", { name: "Legenda" }).textContent).toContain("Meta");
    const tabela = screen.getByRole("table");
    expect(within(tabela).getByRole("columnheader", { name: "Saldo" })).toBeTruthy();
    expect(within(tabela).getByRole("row", { name: /novembro/ }).textContent).toContain(
      "-R$ 500,00",
    );
  });

  it("linha de saldo liga meses vizinhos", () => {
    const { container } = render(
      <BarrasMensais
        titulo="E"
        meses={[
          { ...(MESES[0] as MesGrafico) },
          { ...(MESES[2] as MesGrafico), chave: "2026-10", rotulo: "out" },
        ]}
      />,
    );
    expect(container.querySelectorAll("polyline")).toHaveLength(1);
  });

  it("desenha em pixels reais: largura medida (ResizeObserver) vira o tamanho do svg", () => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 500 });
    const observados: Element[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(el: Element) {
          observados.push(el);
        }
        disconnect() {}
        unobserve() {}
      },
    );
    const { container } = render(<BarrasMensais titulo="E" meses={MESES} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("width")).toBe("500");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 500 260");
    expect(observados).toHaveLength(1);
  });

  it("modo de serie unica usa a serie e a cor dela", () => {
    const { container } = render(
      <BarrasMensais
        titulo="Mercado por mês"
        meses={[{ ...(MESES[0] as MesGrafico), serie: 90_000 }]}
        serieUnica={{ rotulo: "Mercado", cor: "var(--cor-serie-2)" }}
      />,
    );
    const barras = container.querySelectorAll("rect[data-sinal]");
    expect(barras).toHaveLength(1);
    expect(barras[0]?.getAttribute("fill")).toBe("var(--cor-serie-2)");
    expect(within(screen.getByRole("table")).getByText("R$ 900,00")).toBeTruthy();
  });

  it("sem onAlternar: figura estatica, sem botoes e desenho oculto do leitor de tela", () => {
    const { container } = render(<BarrasMensais titulo="E" meses={MESES} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("sem violacoes de acessibilidade (interativo e estatico)", async () => {
    render(
      <main>
        <MensaisControlado />
        <BarrasMensais titulo="Estático" meses={MESES} />
      </main>,
    );
    expect(await violacoesAxe()).toEqual([]);
  });
});

const ITENS = [
  { chave: "a", rotulo: "Mercado", centavos: 100_000, meta: 80_000, detalhe: "20% · 5 lanç." },
  { chave: "b", rotulo: "Outros", centavos: 25_000, selo: "revisar", cor: "var(--cor-serie-3)" },
];

function RankingControlado() {
  const [sel, setSel] = useState<string | null>(null);
  return (
    <BarrasHorizontais
      titulo="Gastos"
      itens={ITENS}
      selecionado={sel}
      onAlternar={(c) => setSel((a) => (a === c ? null : c))}
    />
  );
}

describe("BarrasHorizontais v2", () => {
  it("linhas sao botoes com aria-pressed e nome com valor, meta e selo", () => {
    render(<RankingControlado />);
    const [a, b] = screen.getAllByRole("button");
    expect(a?.getAttribute("aria-label")).toBe(
      "Mercado: R$ 1.000,00, 20% · 5 lanç., meta R$ 800,00",
    );
    expect(b?.getAttribute("aria-label")).toBe("Outros: R$ 250,00, revisar");
    expect(a?.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(a as Element);
    expect(screen.getAllByRole("button")[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByRole("button")[1]?.className).toContain("esmaecido");
    expect(screen.getByRole("status").textContent).toBe("Filtrando por Mercado");
  });

  it("setas (cima/baixo/esq/dir) movem o foco e so uma linha fica no Tab", () => {
    render(<RankingControlado />);
    const [a, b] = screen.getAllByRole("button") as HTMLElement[];
    expect([a?.tabIndex, b?.tabIndex]).toEqual([0, -1]);
    a?.focus();
    fireEvent.keyDown(a as Element, { key: "ArrowDown" });
    expect(document.activeElement).toBe(b);
    fireEvent.keyDown(b as Element, { key: "ArrowUp" });
    expect(document.activeElement).toBe(a);
    fireEvent.keyDown(a as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(b);
  });

  it("marcador de meta, legenda e coluna Meta na tabela", () => {
    const { container } = render(<RankingControlado />);
    expect(container.querySelectorAll("line")).toHaveLength(1);
    expect(screen.getByRole("list", { name: "Legenda" }).textContent).toContain("Meta do período");
    expect(
      within(screen.getByRole("table")).getByRole("columnheader", { name: "Meta" }),
    ).toBeTruthy();
  });

  it("sem violacoes de acessibilidade", async () => {
    render(
      <main>
        <RankingControlado />
      </main>,
    );
    fireEvent.click(screen.getAllByRole("button")[0] as Element);
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("movimento reduzido", () => {
  it.each([
    "src/ui/componentes/Cartao.module.css",
    "src/ui/componentes/BarraProgresso.module.css",
    "src/ui/componentes/BotaoCalendario.module.css",
    "src/ui/graficos/Graficos.module.css",
  ])("%s desliga transicoes com prefers-reduced-motion", (arquivo) => {
    const css = readFileSync(resolve(__dirname, "../..", arquivo), "utf8");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*transition: none/);
  });
});

function Tela() {
  const [mostrar, setMostrar] = useState(true);
  return mostrar ? (
    <BotaoCalendario de="2026-09-01" ate="2026-11-30" onAplicar={() => setMostrar(false)} />
  ) : (
    <p>outra tela</p>
  );
}

describe("ajustes da revisao da #20", () => {
  it("esmaecido nao aplica opacidade ao item inteiro (texto opaco, contraste AA no navegador)", () => {
    for (const arquivo of [
      "src/ui/graficos/Graficos.module.css",
      "src/ui/componentes/BarraProgresso.module.css",
    ]) {
      const css = readFileSync(resolve(__dirname, "../..", arquivo), "utf8");
      expect(/\.esmaecido\s*\{[^}]*opacity/.test(css), arquivo).toBe(false);
      // So a barra/ponto esmaece (o E2E com axe confere o contraste real do texto).
      expect(/\.esmaecido\s+\.\w+[^{]*\{[^}]*opacity:\s*0?\.\d+/.test(css), arquivo).toBe(true);
    }
  });

  it("'nada selecionado' e null nos dois graficos (nada esmaece)", () => {
    const { container } = render(
      <BarrasMensais titulo="E" meses={MESES} selecionado={null} onAlternar={() => undefined} />,
    );
    const opacidades = [...container.querySelectorAll("g[data-mes] g[opacity]")].map((g) =>
      g.getAttribute("opacity"),
    );
    expect(opacidades.every((o) => o === "1")).toBe(true);
    render(
      <BarrasHorizontais
        titulo="C"
        itens={[{ chave: "a", rotulo: "A", centavos: 100 }]}
        selecionado={null}
        onAlternar={() => undefined}
      />,
    );
    for (const b of screen.getAllByRole("button", { name: /^A:/ })) {
      expect(b.className).not.toContain("esmaecido");
    }
  });

  it("o popover do calendario nao passa da largura da janela (360 px)", () => {
    const css = readFileSync(
      resolve(__dirname, "../../src/ui/componentes/BotaoCalendario.module.css"),
      "utf8",
    );
    expect(css).toMatch(/width:\s*min\(22rem,\s*calc\(100vw - 2rem\)\)/);
    expect(css).toMatch(/max-width:\s*calc\(100vw - 2rem\)/);
    expect(css).toMatch(/@media \(max-width: 30rem\)[\s\S]*position:\s*static/);
  });

  it("aplicar: avisa a tela ANTES de devolver o foco", () => {
    let focoNaChamada: Element | null = null;
    const onAplicar = vi.fn(() => {
      focoNaChamada = document.activeElement;
    });
    render(
      <BotaoCalendario
        de="2026-09-01"
        ate="2026-11-30"
        min="2024-12-01"
        max="2026-11-30"
        onAplicar={onAplicar}
      />,
    );
    const gatilho = screen.getByRole("button", { name: "Escolher período" });
    fireEvent.click(gatilho);
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    expect(onAplicar).toHaveBeenCalledOnce();
    expect(focoNaChamada).not.toBe(gatilho);
    expect(document.activeElement).toBe(gatilho);
  });

  it("aplicar: se o botao saiu da pagina, nao tenta focar nem quebra", () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole("button", { name: "Escolher período" }));
    expect(() => fireEvent.click(screen.getByRole("button", { name: "Aplicar" }))).not.toThrow();
    expect(screen.getByText("outra tela")).toBeTruthy();
  });

  it("ResizeObserver: varias notificacoes no mesmo quadro medem uma vez", () => {
    const quadros: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => quadros.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
    let notificar: () => void = () => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          notificar = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    let leituras = 0;
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get() {
        leituras += 1;
        return 500;
      },
    });
    render(<BarrasMensais titulo="E" meses={MESES} />);
    const antes = leituras;
    notificar();
    notificar();
    notificar();
    expect(quadros).toHaveLength(1);
    expect(leituras).toBe(antes);
    quadros[0]?.(0);
    expect(leituras).toBe(antes + 1);
  });

  it("BarrasMensais 'preencher' usa a altura medida (minimo 260)", () => {
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 420,
    });
    const { container } = render(<BarrasMensais titulo="E" meses={MESES} preencher />);
    Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
    expect(container.querySelector("svg")?.getAttribute("height")).toBe("420");
  });

  it("ItemBarra somenteLeitura nao vira botao", () => {
    render(
      <BarrasHorizontais
        titulo="C"
        itens={[
          { chave: "a", rotulo: "A", centavos: 100 },
          { chave: "b", rotulo: "B", centavos: 50, somenteLeitura: true },
        ]}
        onAlternar={() => undefined}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
