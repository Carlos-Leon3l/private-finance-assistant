import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type ArmazenamentoTema, CHAVE_TEMA, chaves, criarCliente } from "../../../../src/nucleo";
import { LIMITE_UPLOAD_BYTES } from "../../../../src/nucleo/dominio/importacao";
import { App } from "../../../../src/ui/app/App";
import { ContextoCliente } from "../../../../src/ui/app/contexto";
import { Fila } from "../../../../src/ui/telas/importar/Fila";
import { violacoesAxe } from "../../axe";
import { type Contadores, handlersPadrao, problema, RESUMO_FALSO } from "./handlers";

const servidor = setupServer();
let c: Contadores;

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
beforeEach(() => {
  c = { importacoes: 0, tarefas: 0, saude: 0, envios: 0, desfazer: [] };
  servidor.use(...handlersPadrao(c));
  document.documentElement.lang = "pt-BR";
  document.title = "Importar";
});
afterEach(() => {
  servidor.resetHandlers();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, "onLine");
  // O onlineManager do TanStack e global: sem o evento "online" as consultas seguintes pausam.
  window.dispatchEvent(new Event("online"));
  delete document.documentElement.dataset.tema;
  window.history.pushState({}, "", "/");
});
afterAll(() => servidor.close());

function memoria(tema?: string): ArmazenamentoTema {
  const valores: Record<string, string> = tema === undefined ? {} : { [CHAVE_TEMA]: tema };
  return {
    getItem: (k) => valores[k] ?? null,
    setItem: (k, v) => {
      valores[k] = v;
    },
  };
}

/** Sinais de cada requisicao (para conferir cancelamento ao sair da tela). */
let sinais: Array<{
  metodo: string;
  url: string;
  signal: AbortSignal | null | undefined;
  corpo: unknown;
}> = [];

async function abrir(tema?: string) {
  sinais = [];
  const cliente = criarCliente({
    fetch: (url, init) => {
      sinais.push({
        metodo: init?.method ?? "GET",
        url: String(url),
        signal: init?.signal,
        corpo: init?.body,
      });
      return fetch(url, init);
    },
  });
  window.history.pushState({}, "", "/importar");
  const consultas = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const resultado = render(
    <App cliente={cliente} consultas={consultas} armazenamentoTema={memoria(tema)} />,
  );
  await screen.findByRole("heading", { level: 1, name: "Importar" });
  return Object.assign(consultas, { desmontar: resultado.unmount });
}

/** Extrato FALSO criado no teste (nada de arquivo real). */
function extrato(
  nome: string,
  conteudo = "OFXHEADER:100\n<STMTTRN>FALSO</STMTTRN>",
  tamanho?: number,
) {
  const arquivo = new File([conteudo], nome, { type: "application/octet-stream" });
  if (tamanho !== undefined) {
    Object.defineProperty(arquivo, "size", { value: tamanho });
  }
  return arquivo;
}

function escolher(arquivo: File) {
  fireEvent.change(screen.getByTestId("entrada-arquivo"), { target: { files: [arquivo] } });
}

const botaoImportar = () => screen.getByRole("button", { name: /Importar extrato|Enviando/ });
const historico = () => screen.getByRole("region", { name: "Importações anteriores" });

/** Da tempo (real) para uma requisicao disparada por intervalo chegar ao MSW. */
const esperarRede = () => new Promise((r) => setTimeout(r, 100));

describe("Importar: escolha e validacao no cliente", () => {
  it("mostra envio, classificacao e historico (mais recente primeiro, com nome da conta)", async () => {
    await abrir();
    expect(screen.getByRole("button", { name: "Escolher arquivo" })).toBeTruthy();
    await within(historico()).findAllByRole("listitem");
    // O nome da conta chega por /contas (outra consulta): espera antes de ler o historico.
    await within(historico()).findByText("Banco de Teste ***99");
    const itens = within(historico()).getAllByRole("listitem");
    expect(itens[0]?.textContent).toContain("Banco de Teste ***99");
    expect(itens[0]?.textContent).toContain("CSV");
    expect(itens[1]?.textContent).toContain("Corrente fictícia");
    expect(itens[1]?.textContent).toContain("38 novas");
    expect(await screen.findByText("Nada esperando a IA")).toBeTruthy();
  });

  it("recusa .exe e arquivo acima de 5 MB sem enviar", async () => {
    await abrir();
    escolher(extrato("programa.exe"));
    expect(screen.getByRole("alert").textContent).toMatch(/\.ofx ou \.csv/);
    fireEvent.click(botaoImportar());
    escolher(extrato("grande.ofx", "x", LIMITE_UPLOAD_BYTES + 1));
    expect(screen.getByRole("alert").textContent).toMatch(/5 MB/);
    fireEvent.click(botaoImportar());
    await esperarRede();
    expect(c.envios).toBe(0);
  });

  it("sem arquivo, 'Importar extrato' pede para escolher e foca o botao", async () => {
    await abrir();
    fireEvent.click(botaoImportar());
    expect(screen.getByRole("alert").textContent).toMatch(/Escolha um extrato/);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Escolher arquivo" }));
  });

  it("arrastar e soltar escolhe o arquivo", async () => {
    await abrir();
    const zona = screen.getByText(/arraste o arquivo/).closest("div") as HTMLElement;
    fireEvent.dragOver(zona, { dataTransfer: { files: [], dropEffect: "none" } });
    fireEvent.drop(zona, { dataTransfer: { files: [extrato("solto.ofx")] } });
    expect(screen.getByText("solto.ofx")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trocar arquivo" })).toBeTruthy();
  });

  it("CSV exige perfil e apelido (erro no campo) e depois envia os dois", async () => {
    await abrir();
    escolher(extrato("conta.csv", "data;valor\n01/01/2026;-1,00"));
    const perfil = await screen.findByRole("combobox", { name: "Perfil do banco" });
    await waitFor(() => expect((perfil as HTMLSelectElement).disabled).toBe(false));
    fireEvent.click(botaoImportar());
    expect(perfil.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Escolha o perfil do banco para ler este CSV.")).toBeTruthy();
    const apelido = screen.getByRole("combobox", { name: "Apelido da conta" });
    expect(apelido.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(perfil);
    await esperarRede();
    expect(c.envios).toBe(0);

    fireEvent.change(perfil, { target: { value: "banco-ficticio" } });
    fireEvent.change(apelido, { target: { value: "Conta de teste" } });
    fireEvent.click(botaoImportar());
    await screen.findByText("Extrato importado");
    expect(c.envios).toBe(1);
    // O multipart nao e lido no MSW (jsdom); conferimos o FormData entregue ao fetch.
    const corpo = sinais.find((s) => s.metodo === "POST")?.corpo as FormData;
    expect(corpo.get("perfil")).toBe("banco-ficticio");
    expect(corpo.get("conta_apelido")).toBe("Conta de teste");
  });
});

describe("Importar: envio e resultado", () => {
  it("OFX: mostra novas, duplicadas, possiveis duplicatas, por regra e na fila", async () => {
    await abrir();
    escolher(extrato("extrato.ofx"));
    fireEvent.click(botaoImportar());
    const titulo = await screen.findByText("Extrato importado");
    expect(document.activeElement).toBe(titulo);
    const resultado = screen.getByRole("region", { name: "Resultado" });
    const pares = within(resultado)
      .getAllByRole("term")
      .map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(pares).toEqual([
      ["Novas", "11"],
      ["Duplicadas", "3"],
      ["Possíveis duplicatas", "2"],
      ["Classificadas por regra", "5"],
      ["Na fila da IA", "6"],
    ]);
    // O arquivo escolhido sai da tela apos o envio.
    expect(screen.queryByText("extrato.ofx")).toBeNull();
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("ja_importado mostra 'Este arquivo já foi importado'", async () => {
    servidor.use(
      http.post("*/api/v1/importacoes", () =>
        HttpResponse.json(
          { ...RESUMO_FALSO, ja_importado: true, novas: 0, duplicadas: 14 },
          { status: 201 },
        ),
      ),
    );
    await abrir();
    escolher(extrato("repetido.ofx"));
    fireEvent.click(botaoImportar());
    expect(await screen.findByText("Este arquivo já foi importado")).toBeTruthy();
  });

  it.each([
    [413, "arquivo_grande_demais", {}, /limite de 5 MB/],
    [415, "tipo_nao_suportado", {}, /só aceita extratos \.ofx ou \.csv/],
    [422, "extrato_invalido", { linha: 7, coluna: "valor" }, /linha 7, coluna “valor”/],
  ])(
    "erro %i (%s) em portugues claro, sem conteudo do arquivo",
    async (status, codigo, extras, texto) => {
      servidor.use(
        http.post("*/api/v1/importacoes", () =>
          problema(status, codigo, {
            ...extras,
            detail: "CONTEUDO-SECRETO-FALSO",
            motivo: "CONTEUDO-SECRETO-FALSO",
          }),
        ),
      );
      await abrir();
      escolher(extrato("ruim.ofx", "CONTEUDO-SECRETO-FALSO"));
      fireEvent.click(botaoImportar());
      const alerta = await screen.findByText(texto);
      expect(alerta).toBeTruthy();
      expect(document.body.textContent).not.toContain("CONTEUDO-SECRETO-FALSO");
    },
  );

  it("botao fica ocupado durante o envio e sair da tela cancela o upload", async () => {
    let liberar: () => void = () => undefined;
    servidor.use(
      http.post("*/api/v1/importacoes", async () => {
        c.envios += 1;
        await new Promise<void>((r) => {
          liberar = r;
        });
        return HttpResponse.json(RESUMO_FALSO, { status: 201 });
      }),
    );
    await abrir();
    escolher(extrato("lento.ofx"));
    fireEvent.click(botaoImportar());
    await waitFor(() => expect(botaoImportar().getAttribute("aria-busy")).toBe("true"));
    expect(botaoImportar().textContent).toContain("Enviando extrato…");
    expect(
      (screen.getByRole("button", { name: "Trocar arquivo" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    // Duplo clique nao envia de novo.
    fireEvent.click(botaoImportar());
    await waitFor(() => expect(c.envios).toBe(1));

    const envio = sinais.find((s) => s.metodo === "POST");
    expect(envio?.signal?.aborted).toBe(false);
    fireEvent.click(screen.getByRole("link", { name: "Painel" }));
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(envio?.signal?.aborted).toBe(true);
    liberar();
  });

  it("'Cancelar envio' aborta e avisa", async () => {
    servidor.use(
      http.post("*/api/v1/importacoes", async () => {
        await new Promise(() => undefined);
        return HttpResponse.json(RESUMO_FALSO, { status: 201 });
      }),
    );
    await abrir();
    escolher(extrato("lento.ofx"));
    fireEvent.click(botaoImportar());
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar envio" }));
    expect(await screen.findByText("Envio cancelado.")).toBeTruthy();
    expect(botaoImportar().getAttribute("aria-busy")).toBeNull();
  });

  it("offline: envio bloqueado com explicacao", async () => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    await abrir();
    escolher(extrato("extrato.ofx"));
    expect((botaoImportar() as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/o envio fica pausado até a rede voltar/)).toBeTruthy();
  });
});

const tarefa = (status: string, itens = 10) => ({
  id: 1,
  tipo: "classificar",
  status,
  tentativas: 1,
  erro: null,
  itens,
});

describe("Importar: progresso da classificacao", () => {
  it("IA offline: aviso do LM Studio (nao e erro fatal) e quantas faltam", async () => {
    servidor.use(
      http.get("*/api/v1/saude", () =>
        HttpResponse.json({ banco: "ok", ia: "offline", tarefas_pendentes: 1 }),
      ),
      http.get("*/api/v1/tarefas", () => HttpResponse.json([tarefa("pendente", 4)])),
    );
    await abrir();
    expect(
      await screen.findByText(/a classificação continua quando o LM Studio estiver ligado/),
    ).toBeTruthy();
    expect(screen.getByText("Classificação pausada")).toBeTruthy();
    expect(screen.getByText("4 transações")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("polling de 3 s so enquanto ha pendentes; para ao terminar", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    servidor.use(
      http.get("*/api/v1/tarefas", () => {
        c.tarefas += 1;
        return HttpResponse.json([tarefa(c.tarefas === 1 ? "processando" : "concluida")]);
      }),
    );
    await abrir();
    await screen.findByText("Classificando…");
    expect(c.tarefas).toBe(1);
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await esperarRede();
    });
    await screen.findByText("Nada esperando a IA");
    // fila_concluida: 1 releitura de tarefas; depois para.
    await waitFor(() => expect(c.tarefas).toBe(3));
    await act(async () => {
      vi.advanceTimersByTime(30_000);
      await esperarRede();
    });
    expect(c.tarefas).toBe(3);
  });

  it("apos importar, mostra a porcentagem e 'Revisar pendentes' ao concluir", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let fase: "vazia" | "metade" | "pronta" = "vazia";
    servidor.use(
      http.get("*/api/v1/tarefas", () => {
        c.tarefas += 1;
        if (fase === "vazia") {
          return HttpResponse.json([]);
        }
        return HttpResponse.json([tarefa(fase === "metade" ? "pendente" : "concluida", 3)]);
      }),
    );
    await abrir();
    await screen.findByText("Nada esperando a IA");
    fase = "metade";
    escolher(extrato("extrato.ofx"));
    fireEvent.click(botaoImportar());
    await screen.findByText("Classificando…");
    const barra = screen.getByRole("progressbar", { name: "Progresso da classificação" });
    expect(barra.getAttribute("value")).toBe("50");
    fase = "pronta";
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await esperarRede();
    });
    await screen.findByText("Classificação concluída");
    const link = screen.getByRole("link", { name: "Revisar pendentes" });
    expect(link.getAttribute("href")).toBe("/transacoes?estado=pendente_revisao");
  });

  it("lotes com falha mostram link para sem_categoria e botao 'Classificar novamente' retoma a fila", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let fase: "falhou" | "retomando" | "concluida" = "falhou";
    let reprocessou = 0;
    servidor.use(
      http.get("*/api/v1/tarefas", () => {
        c.tarefas += 1;
        if (fase === "falhou") {
          return HttpResponse.json([tarefa("falhou", 5)]);
        }
        if (fase === "retomando") {
          return HttpResponse.json([tarefa("processando", 5)]);
        }
        return HttpResponse.json([tarefa("concluida", 5)]);
      }),
      http.post("*/api/v1/classificacao/reprocessar", () => {
        reprocessou += 1;
        fase = "retomando";
        return HttpResponse.json({ enfileiradas: 5 }, { status: 202 });
      }),
    );

    await abrir();
    expect(await screen.findByText(/1 lote não foi classificado/)).toBeTruthy();
    const linkSemCategoria = screen.getByRole("link", { name: "Ver sem categoria" });
    expect(linkSemCategoria.getAttribute("href")).toBe("/transacoes?estado=sem_categoria");
    expect(await violacoesAxe()).toEqual([]);

    const botaoRetomar = screen.getByRole("button", { name: "Classificar novamente" });
    fireEvent.click(botaoRetomar);

    await screen.findByText("Classificando…");
    expect(reprocessou).toBe(1);
    const barra = screen.getByRole("progressbar", { name: "Progresso da classificação" });
    expect(barra.getAttribute("value")).toBe("0");

    fase = "concluida";
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await esperarRede();
    });
    await screen.findByText("Classificação concluída");
    expect(screen.queryByText(/lote não foi classificado/)).toBeNull();
  });

  it("sair da tela para o polling de tarefas; desmontar para tarefas e saude", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    servidor.use(
      http.get("*/api/v1/tarefas", () => {
        c.tarefas += 1;
        return HttpResponse.json([tarefa("processando")]);
      }),
      http.get("*/api/v1/saude", () => {
        c.saude += 1;
        return HttpResponse.json({ banco: "ok", ia: "online", tarefas_pendentes: 1 });
      }),
    );
    const app = await abrir();
    await screen.findByText("Classificando…");
    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await esperarRede();
    });
    expect(c.tarefas).toBe(2);
    fireEvent.click(screen.getByRole("link", { name: "Painel" }));
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    const tarefasAoSair = c.tarefas;
    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await esperarRede();
    });
    // /tarefas e exclusivo da tela Importar: para ao sair; /saude segue ativo na Casca (RF-02).
    expect(c.tarefas).toBe(tarefasAoSair);

    app.desmontar();
    const aposDesmontar = { tarefas: c.tarefas, saude: c.saude };
    await act(async () => {
      vi.advanceTimersByTime(60_000);
      await esperarRede();
    });
    expect({ tarefas: c.tarefas, saude: c.saude }).toEqual(aposDesmontar);
  });
});

describe("Importar: historico e desfazer", () => {
  it("historico vazio: estado vazio com CTA", async () => {
    servidor.use(http.get("*/api/v1/importacoes", () => HttpResponse.json([])));
    await abrir();
    expect(await within(historico()).findByText("Nenhuma importação ainda")).toBeTruthy();
    expect(within(historico()).getByRole("button", { name: "Escolher arquivo" })).toBeTruthy();
  });

  it("erro no historico: mensagem e tentar de novo", async () => {
    let falhar = true;
    servidor.use(
      http.get("*/api/v1/importacoes", () =>
        falhar ? problema(500, "erro_interno") : HttpResponse.json([]),
      ),
    );
    await abrir();
    // 5xx e repetido 2 vezes pelo hook antes de mostrar o erro.
    const botao = await within(historico()).findByRole(
      "button",
      { name: "Tentar novamente" },
      { timeout: 6000 },
    );
    falhar = false;
    fireEvent.click(botao);
    expect(await within(historico()).findByText("Nenhuma importação ainda")).toBeTruthy();
  });

  it("desfazer exige confirmacao; cancelar nao apaga nada", async () => {
    await abrir();
    const botoes = await within(historico()).findAllByRole("button", {
      name: /^Desfazer importação nº/,
    });
    fireEvent.click(botoes[0] as HTMLElement);
    const dialogo = screen.getByRole("alertdialog", { name: "Desfazer esta importação?" });
    expect(dialogo.textContent).toContain("12 transações importadas saem");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(c.desfazer).toEqual([]);
  });

  it("confirmar desfaz, avisa e atualiza o historico", async () => {
    await abrir();
    await waitFor(() => expect(c.importacoes).toBe(1));
    const botoes = await within(historico()).findAllByRole("button", {
      name: /^Desfazer importação nº/,
    });
    fireEvent.click(botoes[0] as HTMLElement);
    const dialogo = screen.getByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Desfazer importação" }));
    await screen.findByText("Importação desfeita. Painel e transações já foram atualizados.");
    expect(c.desfazer).toEqual([2]);
    await waitFor(() => expect(c.importacoes).toBe(2));
  });
});

describe("Importar: acessibilidade", () => {
  it.each(["claro", "escuro", "bege"])("sem violacoes (axe), tema %s", async (t) => {
    await abrir(t);
    await within(historico()).findAllByRole("listitem");
    expect(document.documentElement.dataset.tema).toBe(t);
    expect(await violacoesAxe()).toEqual([]);
  });

  it("sem violacoes com CSV, erros nos campos e resultado", async () => {
    servidor.use(
      http.get("*/api/v1/saude", () =>
        HttpResponse.json({ banco: "ok", ia: "offline", tarefas_pendentes: 0 }),
      ),
    );
    await abrir();
    escolher(extrato("conta.csv"));
    await screen.findByRole("combobox", { name: "Perfil do banco" });
    fireEvent.click(botaoImportar());
    expect(await violacoesAxe()).toEqual([]);
    escolher(extrato("extrato.ofx"));
    fireEvent.click(botaoImportar());
    await screen.findByText("Extrato importado");
    expect(await violacoesAxe()).toEqual([]);
    const botoes = await within(historico()).findAllByRole("button", {
      name: /^Desfazer importação nº/,
    });
    fireEvent.click(botoes[0] as HTMLElement);
    expect(await violacoesAxe()).toEqual([]);
  });
});

describe("Importar: ajustes da revisao", () => {
  it("erro geral do envio (409) e anunciado como alerta", async () => {
    servidor.use(http.post("*/api/v1/importacoes", () => problema(409, "conflito")));
    await abrir();
    escolher(extrato("extrato.ofx"));
    fireEvent.click(botaoImportar());
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/conflito com uma importação/);
  });

  it("perfis vazios: foco vai para a mensagem, nao para o select desabilitado", async () => {
    servidor.use(http.get("*/api/v1/perfis", () => HttpResponse.json({ nomes: [] })));
    await abrir();
    escolher(extrato("conta.csv"));
    const aviso = await screen.findByText(/Nenhum perfil de CSV foi configurado/);
    fireEvent.click(botaoImportar());
    expect(document.activeElement).toBe(aviso.closest("p"));
    expect(c.envios).toBe(0);
  });

  it("perfis com erro: foco vai para 'Tentar de novo'", async () => {
    servidor.use(http.get("*/api/v1/perfis", () => problema(404, "rota_inexistente")));
    await abrir();
    escolher(extrato("conta.csv"));
    const retentar = await screen.findByRole("button", { name: "Tentar de novo" });
    fireEvent.click(botaoImportar());
    expect(document.activeElement).toBe(retentar);
  });

  it("soltar arquivo fora da zona nao abre o arquivo na aba (so enquanto a tela esta aberta)", async () => {
    const soltar = () => {
      const evento = new Event("drop", { bubbles: true, cancelable: true });
      document.body.dispatchEvent(evento);
      return evento.defaultPrevented;
    };
    await abrir();
    expect(soltar()).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "Painel" }));
    await screen.findByRole("heading", { level: 1, name: "Painel" });
    expect(soltar()).toBe(false);
  });

  it("ficar offline com o dialogo de desfazer aberto fecha o dialogo e avisa", async () => {
    await abrir();
    const botoes = await within(historico()).findAllByRole("button", {
      name: /^Desfazer importação nº/,
    });
    fireEvent.click(botoes[0] as HTMLElement);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    // Espera a saida terminar de fato (durante a animacao a camada fica aria-hidden/inert).
    await waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull());
    expect(await screen.findByText(/Sem conexão: nada foi desfeito/)).toBeTruthy();
    expect(c.desfazer).toEqual([]);
  });

  it("botoes de desfazer tem nomes unicos", async () => {
    await abrir();
    const botoes = await within(historico()).findAllByRole("button", {
      name: /^Desfazer importação nº/,
    });
    const nomes = botoes.map((b) => b.getAttribute("aria-label"));
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(nomes[0]).toContain("nº 2, Banco de Teste ***99");
  });

  it("cache antigo sem fila ativa nao anuncia 'concluida' antes de reler /tarefas", async () => {
    let liberar: () => void = () => undefined;
    servidor.use(
      http.get("*/api/v1/tarefas", async () => {
        await new Promise<void>((r) => {
          liberar = r;
        });
        return HttpResponse.json([tarefa("concluida", 6)]);
      }),
    );
    const enviadoEm = Date.now();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Leitura de ANTES do envio: fila vazia.
    qc.setQueryData(chaves.tarefas(), [], { updatedAt: enviadoEm - 5_000 });
    render(
      <ContextoCliente.Provider value={criarCliente()}>
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <Fila enfileiradas={6} enviadoEm={enviadoEm} />
          </MemoryRouter>
        </QueryClientProvider>
      </ContextoCliente.Provider>,
    );
    expect(screen.getByText("Conferindo a fila…")).toBeTruthy();
    expect(screen.queryByText("Classificação concluída")).toBeNull();
    await esperarRede();
    expect(screen.queryByText("Classificação concluída")).toBeNull();
    liberar();
    expect(await screen.findByText("Classificação concluída")).toBeTruthy();
  });
});
