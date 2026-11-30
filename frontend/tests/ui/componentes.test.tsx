import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Aviso,
  BannerOffline,
  Botao,
  Campo,
  CartaoMetrica,
  Dialogo,
  ErroComRetentativa,
  EstadoVazio,
  Folha,
  Seletor,
  Selo,
} from "../../src/ui/componentes";
import { BarrasHorizontais, BarrasMensais } from "../../src/ui/graficos";
import { violacoesAxe } from "./axe";
import { simularMovimentoReduzido } from "./movimento";

describe("Botao", () => {
  it("carregando: aria-disabled (sem disabled, o foco fica), aria-busy e bloqueia clique", () => {
    const onClick = vi.fn();
    render(
      <Botao carregando onClick={onClick}>
        Salvar
      </Botao>,
    );
    const botao = screen.getByRole("button", { name: /Salvar/ });
    expect(botao).toHaveProperty("disabled", false);
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("aria-busy")).toBe("true");
    botao.focus();
    fireEvent.click(botao);
    expect(onClick).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(botao);
  });

  it("carregando: nao envia o formulario", () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Botao type="submit" carregando>
          Enviar
        </Botao>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("type padrao e 'button' (nunca envia formulario sem querer)", () => {
    render(<Botao variante="fantasma">Limpar</Botao>);
    expect(screen.getByRole("button").getAttribute("type")).toBe("button");
  });
});

describe("CartaoMetrica e Selo", () => {
  it("formata centavos com formatarCentavos e mostra selo com texto (nao so cor)", () => {
    render(
      <CartaoMetrica
        rotulo="Saldo"
        centavos={-123_456}
        selo={<Selo tom="saida">No vermelho</Selo>}
        variacao={{ texto: "pior que outubro", direcao: "desce", tom: "saida" }}
      />,
    );
    expect(screen.getByText("-R$ 1.234,56")).toBeTruthy();
    expect(screen.getByText("No vermelho")).toBeTruthy();
    expect(screen.getByText("pior que outubro")).toBeTruthy();
  });

  it("carregando: sem valor, anuncia carregamento", () => {
    render(<CartaoMetrica rotulo="Saldo" centavos={100} carregando />);
    expect(screen.queryByText("R$ 1,00")).toBeNull();
    expect(screen.getByText("Carregando valor")).toBeTruthy();
  });
});

describe("Campo e Seletor", () => {
  it("rotulo associado; erro liga aria-invalid e aria-describedby", () => {
    render(
      <>
        <Campo rotulo="Data" dica="Dia/mês/ano" erro="Essa data não existe." />
        <Seletor rotulo="Categoria" opcoes={[{ valor: "a", rotulo: "Mercado" }]} />
      </>,
    );
    const campo = screen.getByLabelText("Data");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    const ids = (campo.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual([
      "Dia/mês/ano",
      "Essa data não existe.",
    ]);
    expect(screen.getByLabelText("Categoria").tagName).toBe("SELECT");
  });
});

let desfazer: (() => void) | null = null;

afterEach(() => {
  desfazer?.();
  desfazer = null;
});

function FolhaDeTeste() {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)}>
        Abrir
      </button>
      <Folha aberta={aberta} onFechar={() => setAberta(false)} titulo="Detalhes">
        <button type="button">Primeiro</button>
        <button type="button">Último</button>
      </Folha>
    </>
  );
}

describe("Folha", () => {
  it("prende o foco, fecha com Esc e devolve o foco", () => {
    render(<FolhaDeTeste />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    abrir.focus();
    fireEvent.click(abrir);
    const folha = screen.getByRole("dialog", { name: "Detalhes" });
    expect(folha.getAttribute("aria-modal")).toBe("true");
    const fechar = within(folha).getByRole("button", { name: "Fechar" });
    const ultimo = within(folha).getByRole("button", { name: "Último" });
    expect(document.activeElement).toBe(fechar);

    ultimo.focus();
    fireEvent.keyDown(folha, { key: "Tab" });
    expect(document.activeElement).toBe(fechar);
    fireEvent.keyDown(folha, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(ultimo);
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(folha, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(abrir);
    expect(document.body.style.overflow).toBe("");
    // Ainda no DOM enquanto a animacao de saida roda, mas fora da arvore acessivel e inerte.
    const camada = folha.parentElement as HTMLElement;
    expect(folha.isConnected).toBe(true);
    expect(camada.dataset.fase).toBe("saindo");
    expect(camada.getAttribute("aria-hidden")).toBe("true");
    expect(camada.hasAttribute("inert")).toBe(true);
    // Fim da animacao de um filho nao desmonta; o da propria folha, sim.
    fireEvent.animationEnd(ultimo);
    expect(folha.isConnected).toBe(true);
    fireEvent.animationEnd(folha);
    expect(folha.isConnected).toBe(false);
    expect(document.activeElement).toBe(abrir);
  });

  it("com movimento reduzido desmonta na hora e devolve o foco", () => {
    desfazer = simularMovimentoReduzido(true);
    render(<FolhaDeTeste />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    abrir.focus();
    fireEvent.click(abrir);
    const folha = screen.getByRole("dialog", { name: "Detalhes" });
    expect(folha.parentElement?.dataset.fase).toBe("aberta");
    fireEvent.keyDown(folha, { key: "Escape" });
    expect(folha.isConnected).toBe(false);
    expect(document.activeElement).toBe(abrir);
  });

  it("reabrir durante a saida volta a prender o foco na mesma folha", () => {
    render(<FolhaDeTeste />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    abrir.focus();
    fireEvent.click(abrir);
    const folha = screen.getByRole("dialog");
    fireEvent.keyDown(folha, { key: "Escape" });
    fireEvent.click(abrir);
    expect(screen.getByRole("dialog")).toBe(folha);
    expect(folha.parentElement?.hasAttribute("inert")).toBe(false);
    expect(folha.contains(document.activeElement)).toBe(true);
  });

  it("deixa o fundo inert enquanto aberta e devolve ao fechar", () => {
    const { container } = render(<FolhaDeTeste />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    const folha = screen.getByRole("dialog");
    expect(container.hasAttribute("inert")).toBe(true);
    expect(folha.closest("[inert]")).toBeNull();
    fireEvent.keyDown(folha, { key: "Escape" });
    expect(container.hasAttribute("inert")).toBe(false);
    fireEvent.animationEnd(folha);
    expect(container.hasAttribute("inert")).toBe(false);
  });
});

function DialogoDeTeste() {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)}>
        Excluir
      </button>
      <Dialogo
        aberto={aberto}
        titulo="Excluir?"
        descricao="x"
        rotuloConfirmar="Excluir regra"
        onConfirmar={() => setAberto(false)}
        onCancelar={() => setAberto(false)}
      />
    </>
  );
}

describe("Dialogo", () => {
  it("alertdialog com foco inicial em Cancelar; confirmando bloqueia acao, Esc e Cancelar", () => {
    const onConfirmar = vi.fn();
    const onCancelar = vi.fn();
    render(
      <Dialogo
        aberto
        perigo
        confirmando
        titulo="Excluir?"
        descricao="Nao pode ser desfeito."
        rotuloConfirmar="Excluir regra"
        onConfirmar={onConfirmar}
        onCancelar={onCancelar}
      />,
    );
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir?" });
    expect(dialogo.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Cancelar");
    const confirmar = within(dialogo).getByRole("button", { name: /Excluir regra/ });
    confirmar.focus();
    fireEvent.click(confirmar);
    expect(onConfirmar).not.toHaveBeenCalled();
    // O foco continua dentro do modal (nao cai no <body>).
    expect(document.activeElement).toBe(confirmar);
    fireEvent.keyDown(dialogo, { key: "Escape" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(onCancelar).not.toHaveBeenCalled();
  });

  it("sem confirmar em andamento, Esc cancela", () => {
    const onCancelar = vi.fn();
    render(
      <Dialogo
        aberto
        titulo="Excluir?"
        descricao="x"
        rotuloConfirmar="Excluir"
        onConfirmar={() => undefined}
        onCancelar={onCancelar}
      />,
    );
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onCancelar).toHaveBeenCalledOnce();
  });

  it("ao fechar anima a saida, devolve o foco e desmonta no fim da animacao", () => {
    render(<DialogoDeTeste />);
    const gatilho = screen.getByRole("button", { name: "Excluir" });
    gatilho.focus();
    fireEvent.click(gatilho);
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo.parentElement?.dataset.fase).toBe("entrando");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(dialogo.parentElement?.dataset.fase).toBe("saindo");
    expect(document.activeElement).toBe(gatilho);
    fireEvent.animationEnd(dialogo);
    expect(dialogo.isConnected).toBe(false);

    desfazer = simularMovimentoReduzido(true);
    fireEvent.click(gatilho);
    const deNovo = screen.getByRole("alertdialog");
    fireEvent.keyDown(deNovo, { key: "Escape" });
    expect(deNovo.isConnected).toBe(false);
    expect(document.activeElement).toBe(gatilho);
  });
});

describe("estados", () => {
  it("vazio com acao, erro com retentativa (role=alert), aviso (role=status), offline", async () => {
    document.documentElement.lang = "pt-BR";
    document.title = "Estados";
    const acao = vi.fn();
    const tentar = vi.fn();
    render(
      <main>
        <h1>Estados</h1>
        <EstadoVazio
          titulo="Nada aqui"
          descricao="Importe um extrato."
          acao={{ rotulo: "Importar extrato", onClick: acao }}
        />
        <ErroComRetentativa mensagem="A API não respondeu." onTentarNovamente={tentar} />
        <Aviso tom="sucesso">Salvo.</Aviso>
        <BannerOffline offline />
      </main>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Importar extrato" }));
    expect(acao).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(tentar).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert").textContent).toContain("A API não respondeu.");
    expect(screen.getAllByRole("status").map((s) => s.textContent)).toEqual([
      "Salvo.",
      expect.stringContaining("Sem conexão."),
    ]);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("BannerOffline mantem a regiao viva vazia quando online", () => {
    render(<BannerOffline offline={false} />);
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("graficos", () => {
  it("BarrasHorizontais: figure + figcaption, rotulos diretos e tabela equivalente", () => {
    render(
      <BarrasHorizontais
        titulo="Gastos"
        itens={[
          { chave: "a", rotulo: "Mercado", centavos: 100_000 },
          { chave: "b", rotulo: "Lazer", centavos: 25_000 },
        ]}
      />,
    );
    const figura = screen.getByRole("figure", { name: "Gastos" });
    expect(within(figura).getAllByText("R$ 1.000,00")).toHaveLength(2); // rotulo + tabela
    const linhas = within(within(figura).getByRole("table")).getAllByRole("row");
    expect(linhas).toHaveLength(3);
  });

  it("BarrasMensais: lacuna explicita, legenda com 'Sem extrato' e eixo compacto", () => {
    render(
      <BarrasMensais
        titulo="Evolução"
        meses={[
          {
            chave: "2026-09",
            rotulo: "set",
            rotuloCompleto: "setembro de 2026",
            valores: { entradas: 500_000, saidas: 420_000 },
          },
          { chave: "2026-10", rotulo: "out", rotuloCompleto: "outubro de 2026", valores: null },
        ]}
      />,
    );
    const figura = screen.getByRole("figure", { name: "Evolução" });
    expect(within(figura).getByRole("list", { name: "Legenda" }).textContent).toContain(
      "Sem extrato",
    );
    const outubro = within(figura).getByRole("row", { name: /outubro de 2026/ });
    expect(outubro.textContent).toContain("Sem extrato");
    expect(figura.textContent).toContain("R$ 5 mil");
    expect(figura.querySelector("pattern")).not.toBeNull();
  });

  it("BarrasMensais: negativo desce abaixo da linha do zero e aparece com sinal", () => {
    render(
      <BarrasMensais
        titulo="Evolução"
        meses={[
          {
            chave: "2026-09",
            rotulo: "set",
            rotuloCompleto: "setembro de 2026",
            valores: { entradas: 500_000, saidas: -30_000 },
          },
        ]}
      />,
    );
    const figura = screen.getByRole("figure", { name: "Evolução" });
    expect(figura.querySelectorAll('[data-sinal="negativo"]')).toHaveLength(1);
    expect(figura.querySelectorAll('[data-sinal="positivo"]')).toHaveLength(1);
    expect(within(figura).getByRole("table").textContent).toContain("-R$ 300,00");
    expect(figura.textContent).toContain("-R$ 1 mil");
  });

  it("BarrasHorizontais: negativo marcado em texto, barra pelo valor absoluto", () => {
    render(
      <BarrasHorizontais
        titulo="Gastos"
        itens={[
          { chave: "a", rotulo: "Mercado", centavos: 100_000 },
          { chave: "b", rotulo: "Estornos", centavos: -25_000 },
        ]}
      />,
    );
    expect(screen.getByText("· negativo", { exact: false })).toBeTruthy();
    expect(screen.getAllByText("-R$ 250,00").length).toBeGreaterThan(0);
  });

  it("BarrasMensais sem lacuna nao mostra a chave 'Sem extrato'", () => {
    render(
      <BarrasMensais
        titulo="Evolução"
        meses={[
          {
            chave: "2026-09",
            rotulo: "set",
            rotuloCompleto: "setembro de 2026",
            valores: { entradas: 1, saidas: 2 },
          },
        ]}
      />,
    );
    expect(screen.getByRole("list", { name: "Legenda" }).textContent).not.toContain("Sem extrato");
  });
});
