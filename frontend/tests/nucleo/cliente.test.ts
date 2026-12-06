import { delay } from "msw";
import { HttpResponse, http } from "msw/http";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { criarCliente, ErroApi, ehErroApi, erroDeProblema, validarBaseApi } from "../../src/nucleo";

const PROBLEMA = { "Content-Type": "application/problem+json" };
const SEGREDO = "PADARIA-SEGREDO-4321 valor 98765";

function problema(status: number, codigo: string, extras: Record<string, unknown> = {}) {
  return HttpResponse.json(
    {
      type: `urn:assistente:problema:${codigo}`,
      title: "titulo do servidor",
      status,
      // O servidor nunca deveria ecoar o corpo; mesmo se ecoar, o cliente ignora `detail`.
      detail: `detalhe do servidor com ${SEGREDO}`,
      ...extras,
    },
    { status, headers: PROBLEMA },
  );
}

const servidor = setupServer();

beforeAll(() => servidor.listen({ onUnhandledFrame: "error" }));
afterEach(() => servidor.resetHandlers());
afterAll(() => servidor.close());

async function capturar(promessa: Promise<unknown>): Promise<ErroApi> {
  try {
    await promessa;
  } catch (erro) {
    if (erro instanceof ErroApi) {
      return erro;
    }
    throw erro;
  }
  throw new Error("esperava ErroApi");
}

function semVazamento(erro: ErroApi): void {
  const tudo = `${erro.mensagem} ${erro.message} ${String(erro)} ${JSON.stringify(erro)}`;
  expect(tudo).not.toContain(SEGREDO);
  expect(tudo).not.toContain("PADARIA");
  expect(tudo).not.toContain("detalhe do servidor");
}

describe("cliente da API", () => {
  const cliente = criarCliente();

  it("usa base relativa /api/v1 e devolve JSON em 200", async () => {
    servidor.use(
      http.get("*/api/v1/saude", ({ request }) => {
        expect(new URL(request.url).pathname).toBe("/api/v1/saude");
        expect(request.headers.get("accept")).toContain("application/json");
        return HttpResponse.json({ status: "ok" });
      }),
    );
    await expect(cliente.get<{ status: string }>("/saude")).resolves.toEqual({ status: "ok" });
    expect(cliente.baseUrl).toBe("/api/v1");
  });

  it("envia corpo JSON em POST e aceita 204", async () => {
    servidor.use(
      http.post("*/api/v1/eco", async ({ request }) => {
        expect(request.headers.get("content-type")).toBe("application/json");
        expect(await request.json()).toEqual({ a: 1 });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(cliente.post("/eco", { a: 1 })).resolves.toBeUndefined();
  });

  it("422 problem+json com linha/coluna vira ErroApi sem o corpo enviado", async () => {
    servidor.use(
      http.post("*/api/v1/importacoes", () =>
        problema(422, "extrato_invalido", { motivo: SEGREDO, linha: 12, coluna: "valor" }),
      ),
    );
    const erro = await capturar(cliente.post("/importacoes", { descricao: SEGREDO }));
    expect(erro).toBeInstanceOf(ErroApi);
    expect(ehErroApi(erro)).toBe(true);
    expect(erro.status).toBe(422);
    expect(erro.codigo).toBe("extrato_invalido");
    expect(erro.linha).toBe(12);
    expect(erro.coluna).toBe("valor");
    expect(erro.mensagem).toBe(
      "O extrato não pôde ser lido: o arquivo tem um erro (linha 12, coluna valor).",
    );
    expect(erro.ehErroDoCliente).toBe(true);
    semVazamento(erro);
  });

  it("coluna com texto suspeito e descartada", () => {
    const erro = erroDeProblema(422, {
      type: "urn:assistente:problema:extrato_invalido",
      linha: 3,
      coluna: `<script>${SEGREDO}</script>`,
    });
    expect(erro.coluna).toBeUndefined();
    expect(erro.mensagem).toContain("(linha 3)");
    semVazamento(erro);
  });

  it("422 de validacao", async () => {
    servidor.use(
      http.patch("*/api/v1/transacoes/1", () =>
        problema(422, "validacao", { erros: [{ loc: ["body", "categoria"], type: "missing" }] }),
      ),
    );
    const erro = await capturar(cliente.patch("/transacoes/1", { categoria: SEGREDO }));
    expect(erro.codigo).toBe("validacao");
    expect(erro.mensagem).toBe("Alguns campos enviados estão inválidos. Confira e tente de novo.");
    expect(erro.linha).toBeUndefined();
    semVazamento(erro);
  });

  it("413 arquivo grande demais", async () => {
    servidor.use(http.post("*/api/v1/importacoes", () => problema(413, "corpo_grande_demais")));
    const corpo = new FormData();
    corpo.append("arquivo", new Blob([SEGREDO]), "extrato.ofx");
    const erro = await capturar(cliente.post("/importacoes", corpo));
    expect(erro.status).toBe(413);
    expect(erro.codigo).toBe("corpo_grande_demais");
    expect(erro.mensagem).toBe("O arquivo é grande demais para o assistente aceitar.");
    semVazamento(erro);
  });

  it("415 tipo nao suportado", async () => {
    servidor.use(http.post("*/api/v1/importacoes", () => problema(415, "tipo_nao_suportado")));
    const erro = await capturar(cliente.post("/importacoes", { x: SEGREDO }));
    expect(erro.status).toBe(415);
    expect(erro.mensagem).toBe("Tipo de arquivo não suportado. Envie um extrato em OFX ou CSV.");
    semVazamento(erro);
  });

  it("403 origem_invalida explica o endereco 127.0.0.1", async () => {
    servidor.use(http.get("*/api/v1/resumo", () => problema(403, "origem_invalida")));
    const erro = await capturar(cliente.get("/resumo"));
    expect(erro.status).toBe(403);
    expect(erro.codigo).toBe("origem_invalida");
    expect(erro.mensagem).toContain("127.0.0.1");
    expect(erro.mensagem).toContain(".ts.net");
    semVazamento(erro);
  });

  it("429 traz a espera do Retry-After e a mensagem de acesso, sem ecoar nada", async () => {
    servidor.use(
      http.post("*/api/v1/sessao", () => {
        const r = problema(429, "muitas_tentativas");
        r.headers.set("Retry-After", "42");
        return r;
      }),
    );
    const erro = await capturar(cliente.post("/sessao", { login: "ana", senha: SEGREDO }));
    expect(erro.status).toBe(429);
    expect(erro.codigo).toBe("muitas_tentativas");
    expect(erro.esperaSegundos).toBe(42);
    expect(erro.mensagem).toContain("Muitas tentativas");
    semVazamento(erro);
  });

  it("401 credenciais_invalidas usa a mensagem unica; 429 sem Retry-After fica sem espera", async () => {
    servidor.use(
      http.post("*/api/v1/sessao", () => problema(401, "credenciais_invalidas")),
      http.get("*/api/v1/eu", () => problema(429, "muitas_tentativas")),
    );
    const e1 = await capturar(cliente.post("/sessao", { login: "ana", senha: SEGREDO }));
    expect(e1.mensagem).toBe("Usuário ou senha incorretos.");
    semVazamento(e1);
    const e2 = await capturar(cliente.get("/eu"));
    expect(e2.esperaSegundos).toBeUndefined();
  });

  it("erro sem corpo problem+json ainda vira ErroApi por status", async () => {
    servidor.use(
      http.get("*/api/v1/quebrado", () => new HttpResponse("<html>oops</html>", { status: 500 })),
    );
    const erro = await capturar(cliente.get("/quebrado"));
    expect(erro.status).toBe(500);
    expect(erro.codigo).toBe("http_500");
    expect(erro.mensagem).toBe("Erro interno no assistente. Tente de novo.");
    expect(erro.ehErroDoCliente).toBe(false);
  });

  it("200 com corpo que nao e JSON vira resposta_invalida", async () => {
    servidor.use(
      http.get("*/api/v1/estranho", () => new HttpResponse("nao-json", { status: 200 })),
    );
    const erro = await capturar(cliente.get("/estranho"));
    expect(erro.codigo).toBe("resposta_invalida");
    expect(erro.status).toBe(0);
  });

  it("erro de rede vira codigo 'rede' com mensagem em portugues", async () => {
    servidor.use(http.get("*/api/v1/saude", () => HttpResponse.error()));
    const erro = await capturar(cliente.get("/saude"));
    expect(erro.status).toBe(0);
    expect(erro.codigo).toBe("rede");
    expect(erro.mensagem).toBe(
      "Não consegui falar com o assistente. Verifique se ele está rodando e tente de novo.",
    );
  });

  it("sem conexao (navigator.onLine = false) vira codigo 'offline'", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    servidor.use(http.get("*/api/v1/saude", () => HttpResponse.error()));
    const erro = await capturar(cliente.get("/saude"));
    expect(erro.codigo).toBe("offline");
  });

  it("timeout aborta a requisicao e vira codigo 'timeout'", async () => {
    servidor.use(
      http.get("*/api/v1/lento", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const rapido = criarCliente({ timeoutMs: 30 });
    const erro = await capturar(rapido.get("/lento"));
    expect(erro.codigo).toBe("timeout");
    expect(erro.mensagem).toBe("O assistente demorou demais para responder. Tente de novo.");
  });

  it("AbortSignal do chamador cancela (codigo 'cancelado')", async () => {
    servidor.use(
      http.get("*/api/v1/lento", async () => {
        await delay("infinite");
        return HttpResponse.json({});
      }),
    );
    const controle = new AbortController();
    const promessa = cliente.get("/lento", { signal: controle.signal });
    controle.abort();
    const erro = await capturar(promessa);
    expect(erro.codigo).toBe("cancelado");

    const jaCancelado = new AbortController();
    jaCancelado.abort();
    const erro2 = await capturar(cliente.get("/lento", { signal: jaCancelado.signal }));
    expect(erro2.codigo).toBe("cancelado");
  });

  it("nunca escreve no console", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    servidor.use(
      http.post("*/api/v1/importacoes", () => problema(422, "extrato_invalido", { linha: 1 })),
      http.get("*/api/v1/saude", () => HttpResponse.error()),
    );
    await capturar(cliente.post("/importacoes", { descricao: SEGREDO }));
    await capturar(cliente.get("/saude"));
    for (const espiao of espioes) {
      expect(espiao).not.toHaveBeenCalled();
    }
  });
});

describe("base da API", () => {
  it.each(["/api/v1", "/api/v1/", "/outra/base"])("aceita caminho relativo %s", (base) => {
    expect(() => criarCliente({ baseUrl: base })).not.toThrow();
    expect(validarBaseApi(base)).toBe(base.replace(/\/$/, ""));
  });

  it.each([
    "http://127.0.0.1:8000/api/v1",
    "https://exemplo.invalido/api",
    "//exemplo.invalido/api",
    "/\\exemplo.invalido/api",
    "javascript:alert(1)",
    "api/v1",
    "",
    "/api v1",
    "/api?x=1",
  ])("rejeita base %j", (base) => {
    expect(() => criarCliente({ baseUrl: base })).toThrow(RangeError);
  });
});

describe("erros transitorios e corpos problematicos", () => {
  const cliente = criarCliente();

  it.each([408, 429])("%s nao e erro definitivo do cliente (pode retentar)", async (status) => {
    servidor.use(http.get("*/api/v1/saude", () => problema(status, "http")));
    const erro = await capturar(cliente.get("/saude"));
    expect(erro.status).toBe(status);
    expect(erro.ehErroDoCliente).toBe(false);
    semVazamento(erro);
  });

  it("404 e 422 continuam definitivos", () => {
    expect(erroDeProblema(404, undefined).ehErroDoCliente).toBe(true);
    expect(erroDeProblema(422, undefined).ehErroDoCliente).toBe(true);
  });

  it("4xx com problem+json malformado vira ErroApi pelo status, sem vazar o corpo", async () => {
    servidor.use(
      http.post(
        "*/api/v1/importacoes",
        () =>
          new HttpResponse(`{"type": "urn:assistente:problema:x", ${SEGREDO}`, {
            status: 422,
            headers: PROBLEMA,
          }),
      ),
    );
    const erro = await capturar(cliente.post("/importacoes", { descricao: SEGREDO }));
    expect(erro.status).toBe(422);
    expect(erro.codigo).toBe("http_422");
    expect(erro.mensagem).toBe("Os dados enviados são inválidos.");
    semVazamento(erro);
  });

  it("problem+json com type estranho ou campos de tipo errado usa so o status", () => {
    const erro = erroDeProblema(409, {
      type: "urn:assistente:problema:Codigo Com Espaco",
      linha: "12",
      coluna: 3,
    });
    expect(erro.codigo).toBe("http_409");
    expect(erro.linha).toBeUndefined();
    expect(erro.coluna).toBeUndefined();
    expect(erroDeProblema(400, ["lista"]).codigo).toBe("http_400");
    expect(erroDeProblema(403, "texto").codigo).toBe("http_403");
  });

  it("timeout durante a leitura do corpo vira codigo 'timeout'", async () => {
    // fetch falso: cabecalhos chegam na hora, o corpo trava ate o sinal abortar.
    const fetchLento: typeof fetch = async (_url, init) => {
      const sinal = init?.signal;
      const corpo = new ReadableStream<Uint8Array>({
        start(controle) {
          controle.enqueue(new TextEncoder().encode('{"parcial": '));
          sinal?.addEventListener("abort", () =>
            controle.error(new DOMException("abortado", "AbortError")),
          );
        },
      });
      return new Response(corpo, { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const rapido = criarCliente({ timeoutMs: 30, fetch: fetchLento });
    const erro = await capturar(rapido.get("/resumo"));
    expect(erro.codigo).toBe("timeout");
    expect(erro.status).toBe(0);
  });
});
