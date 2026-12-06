/** Textos da tela Pessoas (nucleo puro). Nomes e logins sao FICTICIOS. */
import { describe, expect, it } from "vitest";
import type { Pessoa } from "../../src/nucleo";
import {
  descreverUltimoAcesso,
  mensagemDoCodigoPessoas,
  nomeDaPessoa,
  ordenarPessoas,
} from "../../src/nucleo/pessoas";

const pessoa = (p: Partial<Pessoa> & Pick<Pessoa, "id" | "login">): Pessoa => ({
  nome: null,
  papel: "membro",
  estado: "ativo",
  criado_em: "2026-12-01T10:00:00Z",
  ultimo_acesso_dia: null,
  ...p,
});

describe("nucleo/pessoas", () => {
  it("nome: usa o nome aparado; vazio ou nulo cai no login", () => {
    expect(nomeDaPessoa({ nome: "  Bia ", login: "bia" })).toBe("Bia");
    expect(nomeDaPessoa({ nome: "   ", login: "bia" })).toBe("bia");
    expect(nomeDaPessoa({ nome: null, login: "bia" })).toBe("bia");
  });

  it("ultimo acesso: data AAAA-MM-DD formatada; ausente ou fora do formato = ainda nao entrou", () => {
    expect(descreverUltimoAcesso("2026-12-04")).toBe("Último acesso em 04/12/2026");
    expect(descreverUltimoAcesso(null)).toBe("Ainda não entrou");
    expect(descreverUltimoAcesso("")).toBe("Ainda não entrou");
    expect(descreverUltimoAcesso("<b>x</b>")).toBe("Ainda não entrou");
  });

  it("ordena: ativas antes, admins antes, depois nome (pt-BR, sem caixa) e sem mutar", () => {
    const lista = [
      pessoa({ id: 1, login: "zeca", estado: "desativado", papel: "admin" }),
      pessoa({ id: 2, login: "bia", nome: "Ágata" }),
      pessoa({ id: 3, login: "ana", nome: "ana", papel: "admin" }),
      pessoa({ id: 4, login: "caio", nome: "Bruno" }),
    ];
    const copia = [...lista];
    expect(ordenarPessoas(lista).map((p) => p.id)).toEqual([3, 2, 4, 1]);
    expect(lista).toEqual(copia);
  });

  it("mensagens por codigo, sem ecoar o detail do servidor", () => {
    expect(mensagemDoCodigoPessoas("ultimo_admin")).toMatch(/pelo menos uma pessoa/);
    expect(mensagemDoCodigoPessoas("so_admin")).toMatch(/Só quem administra/);
    expect(mensagemDoCodigoPessoas("desconhecido")).toBeUndefined();
  });
});
