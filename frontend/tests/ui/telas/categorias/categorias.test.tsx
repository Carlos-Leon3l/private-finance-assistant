import { QueryClient } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type ArmazenamentoTema, CHAVE_TEMA, chaves, criarCliente } from "../../../../src/nucleo";
import {
  EXPLICACAO_PROTEGIDA,
  MENSAGEM_DESTINO_OBRIGATORIO,
  MENSAGEM_NOME_DUPLICADO,
  MENSAGEM_NOME_INVALIDO,
} from "../../../../src/nucleo/dominio/categorias";
import { MENSAGEM_META_INVALIDA } from "../../../../src/nucleo/dominio/orcamentos";
import { App } from "../../../../src/ui/app/App";
import { violacoesAxe } from "../../axe";
import { type EstadoFalso, handlers, novoEstado, problema } from "./servidor";

const servidor = setupServer();
let estado: EstadoFalso;

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  document.documentElement.lang = "pt-BR";
  document.title = "Categorias";
  estado = novoEstado();
  servidor.use(...handlers(estado));
});
afterEach(() => {
  servidor.resetHandlers();
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
  definirOnline(true);
});
afterAll(() => servidor.close());

function definirOnline(online: boolean) {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

function memoria(tema?: string): ArmazenamentoTema {
  const valores: Record<string, string> = tema === undefined ? {} : { [CHAVE_TEMA]: tema };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

function abrir(opcoes: { tema?: string; consultas?: QueryClient } = {}) {
  window.history.pushState({}, "", "/categorias");
  const consultas =
    opcoes.consultas ??
    new QueryClient({
      defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } },
    });
  render(
    <App cliente={criarCliente()} consultas={consultas} armazenamentoTema={memoria(opcoes.tema)} />,
  );
  return consultas;
}

/** Espera a lista carregar (o cartao "Saídas" com itens). */
async function carregada() {
  await screen.findByRole("heading", { level: 1, name: "Categorias" });
  return screen.findByRole("region", { name: "Saídas" });
}

const botao = (nome: string | RegExp, raiz: HTMLElement = document.body) =>
  within(raiz).getByRole("button", { name: nome }) as HTMLButtonElement;

function segurarEscritas(): () => void {
  let soltar: () => void = () => undefined;
  estado.segurar = new Promise<void>((r) => {
    soltar = r;
  });
  return () => {
    estado.segurar = undefined;
    soltar();
  };
}

describe("categorias: lista e estados", () => {
  it("agrupa por tipo (saida, entrada, neutra) com selos e inativas por ultimo", async () => {
    abrir();
    const saidas = await carregada();
    const regioes = ["Saídas", "Entradas", "Neutras"].map((n) =>
      screen.getByRole("region", { name: n }),
    );
    expect(regioes).toHaveLength(3);
    const nomes = within(saidas)
      .getAllByRole("listitem")
      .map((li) => li.querySelector("span")?.textContent);
    expect(nomes).toEqual(["Lazer", "Mercado", "Outros", "Padaria do Bairro", "Antiga"]);
    expect(within(saidas).getByRole("heading", { name: "Saídas" }).parentElement?.textContent).toBe(
      "Saídas5 categorias",
    );
    expect(botao("Editar Investimentos", regioes[2] as HTMLElement)).toBeTruthy();
    expect(within(saidas).getByText("Inativa")).toBeTruthy();
    expect(botao("Ativar Antiga", saidas)).toBeTruthy();
  });

  it("categoria protegida: renomear/desativar/excluir desabilitados com explicacao acessivel", async () => {
    abrir();
    const saidas = await carregada();
    for (const acao of ["Editar Outros", "Desativar Outros", "Excluir Outros"]) {
      const b = botao(acao, saidas);
      expect(b.disabled).toBe(true);
      const ids = b.getAttribute("aria-describedby") ?? "";
      expect(document.getElementById(ids)?.textContent).toBe(EXPLICACAO_PROTEGIDA);
    }
    expect(botao("Editar Mercado", saidas).disabled).toBe(false);
  });

  it("so padrao: convite para criar a primeira categoria propria", async () => {
    estado.categorias = estado.categorias.filter((c) => c.padrao);
    abrir();
    await carregada();
    expect(screen.getByText(/só tem as/)).toBeTruthy();
    fireEvent.click(botao("Criar minha categoria"));
    expect(screen.getByRole("dialog", { name: "Nova categoria" })).toBeTruthy();
  });

  it("carregando mostra skeleton e status; erro tem tentar de novo", async () => {
    let falhar = true;
    servidor.use(
      http.get("*/api/v1/categorias", () =>
        falhar ? problema(500, "erro_interno") : HttpResponse.json(estado.categorias),
      ),
    );
    abrir();
    expect(await screen.findByText("Carregando categorias…")).toBeTruthy();
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Não consegui carregar as categorias");
    expect(alerta.textContent).toContain("Erro interno no assistente");
    expect(alerta.textContent).not.toContain("texto interno do servidor");
    falhar = false;
    fireEvent.click(within(alerta).getByRole("button", { name: /Tentar novamente/ }));
    expect(await screen.findByRole("region", { name: "Saídas" })).toBeTruthy();
  });

  it("offline: acoes ficam desabilitadas", async () => {
    abrir();
    const saidas = await carregada();
    act(() => definirOnline(false));
    expect(botao("Nova categoria").disabled).toBe(true);
    expect(botao("Editar Mercado", saidas).disabled).toBe(true);
    expect(botao("Excluir Mercado", saidas).disabled).toBe(true);
    expect(botao(/Desativar regra padaria/).disabled).toBe(true);
  });
});

describe("categorias: criar e renomear", () => {
  it("cria (nome + tipo): botao ocupado durante o envio, toast e item novo no grupo certo", async () => {
    abrir();
    await carregada();
    fireEvent.click(botao("Nova categoria"));
    const folha = screen.getByRole("dialog", { name: "Nova categoria" });
    fireEvent.change(within(folha).getByLabelText("Nome"), { target: { value: "Pet Imaginário" } });
    fireEvent.change(within(folha).getByLabelText("Tipo"), { target: { value: "neutra" } });
    const soltar = segurarEscritas();
    fireEvent.click(botao(/Criar categoria/, folha));
    await waitFor(() =>
      expect(botao(/Criar categoria/, folha).getAttribute("aria-busy")).toBe("true"),
    );
    // Duplo clique nao envia de novo.
    fireEvent.click(botao(/Criar categoria/, folha));
    soltar();
    expect(await screen.findByText("Categoria “Pet Imaginário” criada.")).toBeTruthy();
    expect(estado.chamadas.filter((c) => c.startsWith("POST"))).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    const neutras = screen.getByRole("region", { name: "Neutras" });
    expect(
      await within(neutras).findByRole("button", { name: "Editar Pet Imaginário" }),
    ).toBeTruthy();
  });

  it("nome duplicado (409) aparece NO campo, em portugues", async () => {
    abrir();
    await carregada();
    fireEvent.click(botao("Nova categoria"));
    const folha = screen.getByRole("dialog", { name: "Nova categoria" });
    const campo = within(folha).getByLabelText("Nome");
    fireEvent.change(campo, { target: { value: "mércado" } });
    fireEvent.click(botao(/Criar categoria/, folha));
    await waitFor(() => expect(campo.getAttribute("aria-invalid")).toBe("true"));
    const descricao = (campo.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ");
    expect(descricao).toContain(MENSAGEM_NOME_DUPLICADO);
    // Digitar limpa o erro.
    fireEvent.change(campo, { target: { value: "Mercadinho" } });
    expect(campo.getAttribute("aria-invalid")).toBeNull();
  });

  it("nome vazio ou so espacos (422) aparece no campo", async () => {
    abrir();
    await carregada();
    fireEvent.click(botao("Nova categoria"));
    const folha = screen.getByRole("dialog", { name: "Nova categoria" });
    fireEvent.click(botao(/Criar categoria/, folha));
    expect(await within(folha).findByText(MENSAGEM_NOME_INVALIDO)).toBeTruthy();
    fireEvent.change(within(folha).getByLabelText("Nome"), { target: { value: "   " } });
    fireEvent.click(botao(/Criar categoria/, folha));
    expect(await within(folha).findByText(MENSAGEM_NOME_INVALIDO)).toBeTruthy();
  });

  it("renomeia e mostra o novo nome; folha vem preenchida", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Padaria do Bairro", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    const campo = within(folha).getByLabelText("Nome") as HTMLInputElement;
    expect(campo.value).toBe("Padaria do Bairro");
    fireEvent.change(campo, { target: { value: "Padaria" } });
    fireEvent.click(botao(/Salvar/, folha));
    expect(await screen.findByText("Categoria renomeada para “Padaria”.")).toBeTruthy();
    expect(estado.chamadas).toContain("PATCH /categorias/7");
  });
});

describe("categorias: ativar/desativar e excluir", () => {
  it("desativa e ativa; mudancas invalidam painel e transacoes", async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0, staleTime: Number.POSITIVE_INFINITY },
      },
    });
    qc.setQueryData(chaves.resumo("2026-11"), { falso: true });
    qc.setQueryData(chaves.transacoes({ mes: "2026-11" }), { falso: true });
    abrir({ consultas: qc });
    const saidas = await carregada();
    fireEvent.click(botao("Desativar Lazer", saidas));
    expect(await screen.findByText("Categoria “Lazer” desativada.")).toBeTruthy();
    expect(qc.getQueryState(chaves.resumo("2026-11"))?.isInvalidated).toBe(true);
    expect(qc.getQueryState(chaves.transacoes({ mes: "2026-11" }))?.isInvalidated).toBe(true);
    fireEvent.click(await within(saidas).findByRole("button", { name: "Ativar Lazer" }));
    expect(await screen.findByText("Categoria “Lazer” ativada.")).toBeTruthy();
  });

  it("422 da API vira toast em portugues (sem o detail do servidor)", async () => {
    servidor.use(http.patch("*/api/v1/categorias/:id", () => problema(422, "categoria_protegida")));
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Desativar Mercado", saidas));
    expect(
      await screen.findByText("Essa categoria é protegida: não pode ser desativada nem excluída."),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("texto interno do servidor");
  });

  it("exclui categoria sem uso apos confirmar no dialogo de perigo", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Antiga", saidas));
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir “Antiga”?" });
    fireEvent.click(botao("Excluir categoria", dialogo));
    expect(await screen.findByText("Categoria “Antiga” excluída.")).toBeTruthy();
    expect(estado.chamadas).toContain("DELETE /categorias/8");
    await waitFor(() =>
      expect(within(saidas).queryByRole("button", { name: "Excluir Antiga" })).toBeNull(),
    );
  });

  it("em uso (409): seletor de destino obrigatorio com todas as ativas, em 2 grupos", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Padaria do Bairro", saidas));
    fireEvent.click(botao("Excluir categoria", screen.getByRole("alertdialog")));
    const folha = await screen.findByRole("dialog", { name: "Excluir “Padaria do Bairro”" });
    const seletor = within(folha).getByLabelText("Mover transações para") as HTMLSelectElement;
    // Ativas e diferentes da propria: mesmo tipo primeiro; outros tipos a parte, com o tipo.
    const grupos = [...seletor.querySelectorAll("optgroup")].map((g) => [
      g.label,
      [...g.querySelectorAll("option")].map((o) => o.text),
    ]);
    expect(seletor.options[0]?.text).toBe("Escolha uma categoria");
    expect(grupos).toEqual([
      ["Mesmo tipo (Saída)", ["Lazer", "Mercado", "Outros"]],
      [
        "Outros tipos",
        ["Outras Entradas (Entrada)", "Salário e Renda (Entrada)", "Investimentos (Neutra)"],
      ],
    ]);
    // Sem destino: erro no campo, nada enviado.
    const antes = estado.chamadas.length;
    fireEvent.click(botao(/Mover e excluir/, folha));
    expect(within(folha).getByText(MENSAGEM_DESTINO_OBRIGATORIO)).toBeTruthy();
    expect(seletor.getAttribute("aria-invalid")).toBe("true");
    expect(estado.chamadas.length).toBe(antes);

    fireEvent.change(seletor, { target: { value: "1" } });
    fireEvent.click(botao(/Mover e excluir/, folha));
    expect(
      await screen.findByText(
        "Categoria “Padaria do Bairro” excluída; transações e regras foram para “Mercado”.",
      ),
    ).toBeTruthy();
    expect(estado.chamadas).toContain("DELETE /categorias/7?mover_para=1");
  });

  it("destino recusado pela API (422): erro no campo, lista recarregada e destino some", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Padaria do Bairro", saidas));
    fireEvent.click(botao("Excluir categoria", screen.getByRole("alertdialog")));
    const folha = await screen.findByRole("dialog", { name: /Excluir “Padaria/ });
    // O destino foi desativado em outra aba depois que a lista carregou.
    const mercado = estado.categorias.find((c) => c.id === 1);
    if (mercado !== undefined) {
      mercado.ativa = false;
    }
    fireEvent.change(within(folha).getByLabelText("Mover transações para"), {
      target: { value: "1" },
    });
    fireEvent.click(botao(/Mover e excluir/, folha));
    expect(await within(folha).findByText(/Esse destino não serve/)).toBeTruthy();
    const seletor = within(folha).getByLabelText("Mover transações para") as HTMLSelectElement;
    await waitFor(() => expect([...seletor.options].map((o) => o.text)).not.toContain("Mercado"));
    expect(seletor.value).toBe("");
  });

  it("origem que sumiu (404) ao mover: mensagem e lista recarregada", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Padaria do Bairro", saidas));
    fireEvent.click(botao("Excluir categoria", screen.getByRole("alertdialog")));
    const folha = await screen.findByRole("dialog", { name: /Excluir “Padaria/ });
    // Excluida em outra aba.
    estado.categorias = estado.categorias.filter((c) => c.id !== 7);
    fireEvent.change(within(folha).getByLabelText("Mover transações para"), {
      target: { value: "1" },
    });
    fireEvent.click(botao(/Mover e excluir/, folha));
    expect(await within(folha).findByText(/não existe mais/)).toBeTruthy();
    await waitFor(() =>
      expect(
        within(saidas).queryByRole("button", { name: "Excluir Padaria do Bairro" }),
      ).toBeNull(),
    );
  });

  it("foco em 2 passos: Excluir, dialogo, folha mover, Cancelar volta ao Excluir", async () => {
    abrir();
    const saidas = await carregada();
    const excluir = botao("Excluir Padaria do Bairro", saidas);
    excluir.focus();
    fireEvent.click(excluir);
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo.contains(document.activeElement)).toBe(true);
    fireEvent.click(botao("Excluir categoria", dialogo));
    const folha = await screen.findByRole("dialog", { name: /Excluir “Padaria/ });
    await waitFor(() => expect(folha.contains(document.activeElement)).toBe(true));
    fireEvent.click(botao("Cancelar", folha));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(excluir);
  });
});

describe("envios: ocupado por linha e cancelamento", () => {
  it("cada linha fica ocupada sozinha; clique repetido na mesma linha nao reenvia", async () => {
    abrir();
    const saidas = await carregada();
    const soltar = segurarEscritas();
    fireEvent.click(botao("Desativar Lazer", saidas));
    await waitFor(() =>
      expect(botao("Desativar Lazer", saidas).getAttribute("aria-busy")).toBe("true"),
    );
    fireEvent.click(botao("Desativar Lazer", saidas));
    // Outra linha segue livre e ganha o proprio indicador.
    expect(botao("Desativar Mercado", saidas).getAttribute("aria-busy")).toBeNull();
    fireEvent.click(botao("Desativar Mercado", saidas));
    await waitFor(() =>
      expect(botao("Desativar Mercado", saidas).getAttribute("aria-busy")).toBe("true"),
    );
    const regra = botao(/Desativar regra padaria/);
    fireEvent.click(regra);
    await waitFor(() => expect(regra.getAttribute("aria-busy")).toBe("true"));
    fireEvent.click(regra);
    soltar();
    expect(await screen.findByText("Categoria “Lazer” desativada.")).toBeTruthy();
    expect(await screen.findByText("Categoria “Mercado” desativada.")).toBeTruthy();
    expect(await screen.findByText("Regra desativada.")).toBeTruthy();
    expect(estado.chamadas.filter((c) => c === "PATCH /categorias/2")).toHaveLength(1);
    expect(estado.chamadas.filter((c) => c === "PATCH /regras/11")).toHaveLength(1);
  });

  it("sair da tela durante o envio cancela e mesmo assim invalida painel e transacoes", async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0, staleTime: Number.POSITIVE_INFINITY },
      },
    });
    qc.setQueryData(chaves.resumo("2026-11"), { falso: true });
    qc.setQueryData(chaves.transacoes({ mes: "2026-11" }), { falso: true });
    abrir({ consultas: qc });
    const saidas = await carregada();
    const soltar = segurarEscritas();
    fireEvent.click(botao("Desativar Lazer", saidas));
    await waitFor(() => expect(estado.chamadas).toContain("PATCH /categorias/2"));
    cleanup();
    await waitFor(() =>
      expect(qc.getQueryState(chaves.resumo("2026-11"))?.isInvalidated).toBe(true),
    );
    expect(qc.getQueryState(chaves.transacoes({ mes: "2026-11" }))?.isInvalidated).toBe(true);
    soltar();
  });

  it("Cancelar na folha durante o envio cancela de verdade (sem toast) e invalida", async () => {
    const qc = new QueryClient({
      defaultOptions: {
        queries: { retry: false, retryDelay: 0, staleTime: Number.POSITIVE_INFINITY },
      },
    });
    qc.setQueryData(chaves.resumo("2026-11"), { falso: true });
    abrir({ consultas: qc });
    await carregada();
    fireEvent.click(botao("Nova categoria"));
    const folha = screen.getByRole("dialog", { name: "Nova categoria" });
    fireEvent.change(within(folha).getByLabelText("Nome"), { target: { value: "Pet" } });
    const soltar = segurarEscritas();
    fireEvent.click(botao(/Criar categoria/, folha));
    await waitFor(() => expect(estado.chamadas).toContain("POST /categorias"));
    fireEvent.click(botao("Cancelar", folha));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(qc.getQueryState(chaves.resumo("2026-11"))?.isInvalidated).toBe(true),
    );
    soltar();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Categoria “Pet” criada.")).toBeNull();
  });
});

describe("regras", () => {
  it("lista padrao, sinal e categoria (ativas primeiro)", async () => {
    abrir();
    const regras = await screen.findByRole("region", { name: "Regras automáticas" });
    const itens = await within(regras).findAllByRole("listitem");
    expect(itens.map((i) => i.querySelector("q")?.textContent)).toEqual([
      "empresa ficticia ltda",
      "padaria pao quente",
      "cinema imaginario",
    ]);
    expect(within(itens[0] as HTMLElement).getByText("Entrada")).toBeTruthy();
    expect(within(itens[0] as HTMLElement).getByText("Salário e Renda")).toBeTruthy();
    expect(within(itens[1] as HTMLElement).getByText("Saída")).toBeTruthy();
    expect(within(itens[1] as HTMLElement).getByText("Padaria do Bairro")).toBeTruthy();
    expect(within(itens[2] as HTMLElement).getByText("Inativa")).toBeTruthy();
  });

  it("desativa uma regra e exclui outra com confirmacao", async () => {
    abrir();
    await screen.findByRole("region", { name: "Regras automáticas" });
    fireEvent.click(await screen.findByRole("button", { name: /Desativar regra padaria/ }));
    expect(await screen.findByText("Regra desativada.")).toBeTruthy();
    expect(estado.chamadas).toContain("PATCH /regras/11");

    fireEvent.click(botao(/Excluir regra cinema/));
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir regra?" });
    expect(dialogo.textContent).toContain("cinema imaginario");
    expect(dialogo.textContent).toContain("Lazer");
    fireEvent.click(botao("Excluir regra", dialogo));
    expect(await screen.findByText("Regra excluída.")).toBeTruthy();
    expect(estado.chamadas).toContain("DELETE /regras/13");
  });

  it("sem regras: estado vazio leva a Transacoes", async () => {
    estado.regras = [];
    abrir();
    const vazio = await screen.findByRole("heading", { name: "Nenhuma regra ainda" });
    expect(vazio).toBeTruthy();
    fireEvent.click(botao("Ir para Transações"));
    await screen.findByRole("heading", { level: 1, name: "Transações" });
    expect(window.location.pathname).toBe("/transacoes");
  });

  it("erro so nas regras nao derruba as categorias", async () => {
    servidor.use(http.get("*/api/v1/regras", () => problema(503, "http")));
    abrir();
    await carregada();
    expect(await screen.findByText("Não consegui carregar as regras")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Saídas" })).toBeTruthy();
  });
});

describe("acessibilidade", () => {
  it.each(["claro", "escuro", "bege"])("sem violacoes (axe) no tema %s", async (tema) => {
    abrir({ tema });
    await carregada();
    await screen.findByRole("button", { name: /Desativar regra padaria/ });
    expect(document.documentElement.dataset.tema).toBe(tema);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes com a folha de criar aberta e com o seletor de destino", async () => {
    abrir();
    await carregada();
    fireEvent.click(botao("Nova categoria"));
    expect(await violacoesAxe()).toEqual([]);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(botao("Excluir Padaria do Bairro"));
    fireEvent.click(botao("Excluir categoria", screen.getByRole("alertdialog")));
    await screen.findByRole("dialog", { name: /Excluir “Padaria/ });
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("categorias: meta mensal e conta como investimento", () => {
  it("mostra a meta na lista e abre a edicao com o valor preenchido", async () => {
    estado.orcamentos = [{ categoria_id: 1, limite_centavos: 60000 }];
    abrir();
    const saidas = await carregada();
    expect(await within(saidas).findByText("Meta R$ 600/mês")).toBeTruthy();
    fireEvent.click(botao("Editar Mercado", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect((within(folha).getByLabelText("Meta mensal (R$)") as HTMLInputElement).value).toBe(
      "600",
    );
  });

  it("cria uma meta: PUT com centavos exatos, sem PATCH e com toast", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Lazer", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    fireEvent.change(within(folha).getByLabelText("Meta mensal (R$)"), {
      target: { value: "450" },
    });
    fireEvent.click(botao(/Salvar/, folha));
    expect(await screen.findByText("Categoria “Lazer” atualizada.")).toBeTruthy();
    expect(estado.chamadas).toContain("PUT /orcamentos/2");
    expect(estado.chamadas.some((c) => c.startsWith("PATCH"))).toBe(false);
    expect(estado.orcamentos).toEqual([{ categoria_id: 2, limite_centavos: 45000 }]);
  });

  it("edita a meta com centavos ('1.200,50' vira 120050 sem float)", async () => {
    estado.orcamentos = [{ categoria_id: 1, limite_centavos: 60000 }];
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Mercado", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    fireEvent.change(within(folha).getByLabelText("Meta mensal (R$)"), {
      target: { value: "1.200,50" },
    });
    fireEvent.click(botao(/Salvar/, folha));
    expect(await screen.findByText("Categoria “Mercado” atualizada.")).toBeTruthy();
    expect(estado.orcamentos).toEqual([{ categoria_id: 1, limite_centavos: 120050 }]);
  });

  it("campo vazio remove a meta (DELETE)", async () => {
    estado.orcamentos = [{ categoria_id: 1, limite_centavos: 60000 }];
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Mercado", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    fireEvent.change(within(folha).getByLabelText("Meta mensal (R$)"), { target: { value: "" } });
    fireEvent.click(botao(/Salvar/, folha));
    expect(await screen.findByText("Categoria “Mercado” atualizada.")).toBeTruthy();
    expect(estado.chamadas).toContain("DELETE /orcamentos/1");
    expect(estado.orcamentos).toEqual([]);
  });

  it("valor invalido (zero, negativo, 3 casas) nao envia nada e aparece no campo", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Mercado", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    const campo = within(folha).getByLabelText("Meta mensal (R$)");
    for (const valor of ["0", "-5", "1,555"]) {
      fireEvent.change(campo, { target: { value: valor } });
      fireEvent.click(botao(/Salvar/, folha));
      expect(await within(folha).findByText(MENSAGEM_META_INVALIDA)).toBeTruthy();
    }
    expect(estado.chamadas.filter((c) => !c.startsWith("GET"))).toEqual([]);
  });

  it("erro 422 ao salvar a meta vira texto em portugues, sem o detail do servidor", async () => {
    servidor.use(http.put("*/api/v1/orcamentos/:id", () => problema(422, "validacao")));
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Lazer", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    fireEvent.change(within(folha).getByLabelText("Meta mensal (R$)"), {
      target: { value: "300" },
    });
    fireEvent.click(botao(/Salvar/, folha));
    expect(
      await within(folha).findByText(
        "Não consegui salvar a meta. Confira o valor e tente de novo.",
      ),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("texto interno do servidor");
  });

  it("meta ausente para entrada e neutra (so saida tem o campo)", async () => {
    abrir();
    const saidas = await carregada();
    const neutras = screen.getByRole("region", { name: "Neutras" });
    fireEvent.click(botao("Editar Investimentos", neutras));
    let folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect(within(folha).queryByLabelText("Meta mensal (R$)")).toBeNull();
    fireEvent.click(botao("Cancelar", folha));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(
      botao("Editar Salário e Renda", screen.getByRole("region", { name: "Entradas" })),
    );
    folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect(within(folha).queryByLabelText("Meta mensal (R$)")).toBeNull();
    expect(saidas).toBeTruthy();
  });

  it("flag investimento so para neutra: nao aparece em saida nem em entrada", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Mercado", saidas));
    let folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect(within(folha).queryByLabelText("Conta como investimento")).toBeNull();
    fireEvent.click(botao("Cancelar", folha));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(
      botao("Editar Salário e Renda", screen.getByRole("region", { name: "Entradas" })),
    );
    folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect(within(folha).queryByLabelText("Conta como investimento")).toBeNull();
  });

  it("marca 'Conta como investimento' na neutra: PATCH com investimento e toast", async () => {
    abrir();
    await carregada();
    fireEvent.click(botao("Editar Investimentos", screen.getByRole("region", { name: "Neutras" })));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect(within(folha).getByText("Aparece no cartão Total investido do Painel.")).toBeTruthy();
    fireEvent.click(within(folha).getByLabelText("Conta como investimento"));
    fireEvent.click(botao(/Salvar/, folha));
    expect(await screen.findByText("Categoria “Investimentos” atualizada.")).toBeTruthy();
    expect(estado.chamadas).toContain("PATCH /categorias/6");
    expect(estado.categorias.find((c) => c.id === 6)?.investimento).toBe(true);
  });

  it("aviso na exclusao (mover) quando a categoria tem meta", async () => {
    estado.orcamentos = [{ categoria_id: 7, limite_centavos: 30000 }];
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Padaria do Bairro", saidas));
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir “Padaria do Bairro”?" });
    fireEvent.click(botao("Excluir categoria", dialogo));
    expect(await screen.findByText("A meta desta categoria não é transferida.")).toBeTruthy();
  });

  it("sem meta, a exclusao (mover) nao mostra o aviso", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Excluir Padaria do Bairro", saidas));
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir “Padaria do Bairro”?" });
    fireEvent.click(botao("Excluir categoria", dialogo));
    await screen.findByRole("dialog", { name: "Excluir “Padaria do Bairro”" });
    expect(screen.queryByText("A meta desta categoria não é transferida.")).toBeNull();
  });

  it("falha ao carregar as metas: aviso, lista segue e o campo de meta fica desligado", async () => {
    servidor.use(http.get("*/api/v1/orcamentos", () => problema(500, "erro_interno")));
    abrir();
    const saidas = await carregada();
    expect(
      await screen.findByText(
        "Não consegui carregar as metas agora. As categorias seguem disponíveis.",
      ),
    ).toBeTruthy();
    expect(within(saidas).getByRole("button", { name: "Editar Mercado" })).toBeTruthy();
    fireEvent.click(botao("Editar Mercado", saidas));
    const folha = screen.getByRole("dialog", { name: "Editar categoria" });
    expect((within(folha).getByLabelText("Meta mensal (R$)") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("axe sem violacoes nas folhas de edicao de saida e de neutra", async () => {
    abrir();
    const saidas = await carregada();
    fireEvent.click(botao("Editar Mercado", saidas));
    screen.getByRole("dialog", { name: "Editar categoria" });
    expect(await violacoesAxe()).toEqual([]);
    fireEvent.click(botao("Cancelar"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(botao("Editar Investimentos", screen.getByRole("region", { name: "Neutras" })));
    screen.getByRole("dialog", { name: "Editar categoria" });
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("categorias: nova tentativa em salvamento em etapas", () => {
  it.each([
    ["422", () => problema(422, "validacao")],
    ["500", () => problema(500, "erro_interno")],
  ])(
    "PATCH ok + PUT %s: a nova tentativa envia so o PUT e o erro fica no campo da meta",
    async (_r, resposta) => {
      servidor.use(
        http.put(
          "*/api/v1/orcamentos/:id",
          () => {
            // A primeira tentativa falha: registra a chamada como o handler padrao faria.
            estado.chamadas.push("PUT /orcamentos/1");
            return resposta();
          },
          { once: true },
        ),
      );
      estado.orcamentos = [{ categoria_id: 1, limite_centavos: 60000 }];
      abrir();
      const saidas = await carregada();
      fireEvent.click(botao("Editar Mercado", saidas));
      const folha = screen.getByRole("dialog", { name: "Editar categoria" });
      fireEvent.change(within(folha).getByLabelText("Nome"), { target: { value: "Mercado Novo" } });
      fireEvent.change(within(folha).getByLabelText("Meta mensal (R$)"), {
        target: { value: "300" },
      });
      fireEvent.click(botao(/Salvar/, folha));
      await waitFor(() =>
        expect(within(folha).getByLabelText("Meta mensal (R$)").getAttribute("aria-invalid")).toBe(
          "true",
        ),
      );
      expect(estado.chamadas.filter((c) => c.startsWith("PATCH"))).toHaveLength(1);

      fireEvent.click(botao(/Salvar/, folha));
      expect(await screen.findByText("Categoria “Mercado Novo” atualizada.")).toBeTruthy();
      expect(estado.chamadas.filter((c) => c.startsWith("PATCH"))).toHaveLength(1);
      expect(estado.chamadas.filter((c) => c.startsWith("PUT"))).toHaveLength(2);
      expect(estado.orcamentos).toEqual([{ categoria_id: 1, limite_centavos: 30000 }]);
    },
  );
});
