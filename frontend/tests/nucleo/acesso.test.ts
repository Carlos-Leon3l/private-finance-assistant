/**
 * Regras de acesso do nucleo (RF-12): paridade com o backend lendo a MESMA tabela de casos
 * (`backend/tests/fixtures/acesso/casos_validacao.json`), destino `volta` seguro, codigo do
 * fragmento e o reconhecimento de sessao perdida.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  caminhoEntrar,
  codigoDoFragmento,
  ErroApi,
  ehEnderecoLocal,
  ehSessaoPerdida,
  formatarCodigo,
  formatarEspera,
  lerRetryAfter,
  type Validacao,
  validarCadastro,
  validarCodigo,
  validarLogin,
  validarNome,
  validarSenha,
  voltaSegura,
} from "../../src/nucleo";

interface Caso {
  readonly id: string;
  readonly campo: "login" | "nome" | "senha" | "codigo";
  readonly entrada: string;
  readonly login?: string;
  readonly esperado?: string;
  readonly erro?: string;
}

const TABELA = resolve(__dirname, "../../../backend/tests/fixtures/acesso/casos_validacao.json");
const CASOS = (JSON.parse(readFileSync(TABELA, "utf-8")) as { casos: Caso[] }).casos;

function validar(caso: Caso): Validacao {
  switch (caso.campo) {
    case "login":
      return validarLogin(caso.entrada);
    case "nome":
      return validarNome(caso.entrada);
    case "senha":
      return validarSenha(caso.entrada, caso.login ?? "");
    case "codigo":
      return validarCodigo(caso.entrada);
  }
}

describe("paridade com o backend (casos_validacao.json)", () => {
  it("a tabela cobre os 4 campos", () => {
    expect(new Set(CASOS.map((c) => c.campo))).toEqual(
      new Set(["login", "nome", "senha", "codigo"]),
    );
    expect(CASOS.length).toBeGreaterThan(30);
  });

  it.each(CASOS.map((c) => [c.id, c] as const))("%s", (_id, caso) => {
    const r = validar(caso);
    if (caso.erro !== undefined) {
      expect(r).toEqual({ ok: false, erro: caso.erro });
    } else {
      expect(r).toEqual({ ok: true, valor: caso.esperado });
    }
  });
});

describe("codigo de convite/redefinicao", () => {
  it("formata como XXXX-XXXX-XXXX e recusa o invalido", () => {
    expect(formatarCodigo("abcd efgh jkmn")).toBe("ABCD-EFGH-JKMN");
    expect(formatarCodigo("UUUU-1234-5678")).toBeNull();
  });

  it("le o codigo do fragmento (com ou sem #, codificado) e recusa lixo", () => {
    expect(codigoDoFragmento("#ABCD-EFGH-JKMN")).toBe("ABCD-EFGH-JKMN");
    expect(codigoDoFragmento("abcd%20efgh%20jkmn")).toBe("ABCD-EFGH-JKMN");
    expect(codigoDoFragmento("")).toBeNull();
    expect(codigoDoFragmento("#")).toBeNull();
    expect(codigoDoFragmento("#%E0%A4%A")).toBeNull();
    expect(codigoDoFragmento(`#${"A".repeat(300)}`)).toBeNull();
  });
});

describe("volta seguro (so caminho interno)", () => {
  it.each([
    "//evil.com",
    "https://x",
    "http://127.0.0.1/",
    "javascript:alert(1)",
    "/\\evil.com",
    "\\\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    " /x",
    "evil.com",
    "",
    "/entrar",
    "/entrar/",
    "/Entrar",
    "/REDEFINIR?x=1",
    "/entrar?volta=/x",
    "/convite#ABCD",
    "/redefinir",
    "/primeiro-acesso",
    `/${"a".repeat(3000)}`,
  ])("%j vira /", (valor) => {
    expect(voltaSegura(valor)).toBe("/");
  });

  it("nulo ou nao-texto vira /", () => {
    expect(voltaSegura(null)).toBe("/");
    expect(voltaSegura(undefined)).toBe("/");
    expect(voltaSegura(42)).toBe("/");
  });

  it.each([
    "/",
    "/transacoes",
    "/transacoes?mes=2026-11&busca=caf%C3%A9",
    "/painel?periodo=mes#topo",
    "/conta",
  ])("%j e aceito como esta", (valor) => {
    expect(voltaSegura(valor)).toBe(valor);
  });

  it("caminhoEntrar leva o destino codificado (ou nada, para /)", () => {
    expect(caminhoEntrar("/transacoes?mes=2026-11")).toBe(
      "/entrar?volta=%2Ftransacoes%3Fmes%3D2026-11",
    );
    expect(caminhoEntrar("/")).toBe("/entrar");
    expect(caminhoEntrar("//evil.com")).toBe("/entrar");
    expect(caminhoEntrar()).toBe("/entrar");
  });
});

describe("validarCadastro", () => {
  it("aponta cada campo e a confirmacao diferente", () => {
    expect(
      validarCadastro({ login: "a b", nome: " ", senha: "curta", confirmacao: "curta" }),
    ).toEqual({
      login: expect.stringContaining("3 a 32"),
      nome: expect.stringContaining("1 a 60"),
      senha: expect.stringContaining("10 caracteres"),
    });
    expect(validarCadastro({ senha: "frase longa ok", confirmacao: "outra coisa" })).toEqual({
      confirmacao: expect.stringContaining("não são iguais"),
    });
    expect(
      validarCadastro({ login: "ana.silva.1", senha: "ANA.SILVA.1", confirmacao: "x" }),
    ).toEqual({
      senha: expect.stringContaining("igual ao usuário"),
    });
    expect(
      validarCadastro({ codigo: "xx", senha: "frase longa ok", confirmacao: "frase longa ok" }),
    ).toEqual({ codigo: expect.stringContaining("Código inválido") });
  });

  it("cadastro valido nao tem erros", () => {
    expect(
      validarCadastro({
        codigo: "abcd-efgh-jkmn",
        login: "Bia_2",
        nome: "Bia",
        senha: "uma frase comprida",
        confirmacao: "uma frase comprida",
      }),
    ).toEqual({});
  });
});

describe("sessao e espera", () => {
  const erro = (status: number, codigo: string) => new ErroApi({ status, codigo, mensagem: "x" });

  it("401 de sessao conta; falha do login e outros status nao", () => {
    expect(ehSessaoPerdida(erro(401, "nao_autenticado"))).toBe(true);
    expect(ehSessaoPerdida(erro(401, "sessao_expirada"))).toBe(true);
    expect(ehSessaoPerdida(erro(401, "http_401"))).toBe(true);
    expect(ehSessaoPerdida(erro(401, "credenciais_invalidas"))).toBe(false);
    expect(ehSessaoPerdida(erro(403, "so_admin"))).toBe(false);
    expect(ehSessaoPerdida(new Error("x"))).toBe(false);
  });

  it("Retry-After: so segundos inteiros, de 1 a 1 dia", () => {
    expect(lerRetryAfter("45")).toBe(45);
    expect(lerRetryAfter(" 900 ")).toBe(900);
    expect(lerRetryAfter("999999")).toBe(86_400);
    expect(lerRetryAfter("0")).toBeUndefined();
    expect(lerRetryAfter("-3")).toBeUndefined();
    expect(lerRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT")).toBeUndefined();
    expect(lerRetryAfter(null)).toBeUndefined();
  });

  it("formata a contagem regressiva", () => {
    expect(formatarEspera(45)).toBe("45 s");
    expect(formatarEspera(65)).toBe("1 min 05 s");
    expect(formatarEspera(900)).toBe("15 min");
    expect(formatarEspera(-1)).toBe("0 s");
  });

  it("enderecos locais", () => {
    expect(ehEnderecoLocal("127.0.0.1")).toBe(true);
    expect(ehEnderecoLocal("LOCALHOST")).toBe(true);
    expect(ehEnderecoLocal("[::1]")).toBe(true);
    expect(ehEnderecoLocal("maquina.tail1234.ts.net")).toBe(false);
    expect(ehEnderecoLocal("192.168.0.10")).toBe(false);
  });
});
