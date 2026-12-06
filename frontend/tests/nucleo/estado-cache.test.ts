import { describe, expect, it } from "vitest";
import {
  chaves,
  chavesInvalidadas,
  chavesSoAdmin,
  filaConcluiu,
  type Gatilho,
  haTarefasAtivas,
  INTERVALO_SAUDE_MS,
  INTERVALO_TAREFAS_MS,
  INVALIDACOES,
  intervaloSaude,
  intervaloTarefas,
  type Mutacao,
  RAIZES,
  type StatusTarefa,
} from "../../src/nucleo";

describe("chaves de cache", () => {
  it("sao estaveis e comecam pela raiz", () => {
    expect(chaves.resumo("2026-03")).toEqual(["resumo", "2026-03"]);
    expect(chaves.saude()).toEqual(["saude"]);
    expect(chaves.categorias()).toEqual(["categorias", { incluir_inativas: false }]);
    for (const raiz of RAIZES) {
      expect(raiz).toMatch(/^[a-z]+$/);
    }
  });

  it("filtros equivalentes geram a mesma chave (sem vazios, ordem fixa)", () => {
    const a = chaves.transacoes({ mes: "2026-03", busca: "", categoria_id: null, sinal: "debito" });
    const b = chaves.transacoes({ sinal: "debito", mes: "2026-03" });
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(chaves.transacoes()).toEqual(["transacoes", {}]);
  });
});

describe("evento fila_concluida", () => {
  it("invalida transacoes, resumo, meses, tarefas e saude", () => {
    expect(new Set(INVALIDACOES.fila_concluida)).toEqual(
      new Set(["transacoes", "resumo", "analise", "meses", "tarefas", "saude"]),
    );
  });

  it("dispara so na transicao ativa -> inativa", () => {
    expect(filaConcluiu(true, false)).toBe(true);
    expect(filaConcluiu(true, true)).toBe(false);
    expect(filaConcluiu(false, false)).toBe(false);
    expect(filaConcluiu(false, true)).toBe(false);
    expect(filaConcluiu(undefined, false)).toBe(false);
  });
});

describe("regras de invalidacao", () => {
  const conjunto = (m: Mutacao) => new Set(INVALIDACOES[m]);

  it("corrigir transacao invalida resumo, meses e transacoes", () => {
    expect(conjunto("corrigir_transacao")).toEqual(
      new Set(["resumo", "analise", "meses", "transacoes", "regras"]),
    );
    expect(chavesInvalidadas("corrigir_transacao")).toContainEqual(["resumo"]);
  });

  it("importar e desfazer invalidam resumo, meses, transacoes, importacoes, tarefas e contas", () => {
    for (const m of ["importar", "desfazer_importacao"] as const) {
      for (const raiz of [
        "resumo",
        "analise",
        "meses",
        "transacoes",
        "importacoes",
        "tarefas",
        "contas",
      ]) {
        expect(conjunto(m).has(raiz as never), `${m} -> ${raiz}`).toBe(true);
      }
    }
  });

  it("mudar categoria/regra invalida categorias, regras, resumo, meses e transacoes", () => {
    const m: Mutacao[] = [
      "criar_categoria",
      "atualizar_categoria",
      "atualizar_regra",
      "excluir_regra",
    ];
    for (const mutacao of m) {
      expect(conjunto(mutacao)).toEqual(
        new Set(["categorias", "regras", "resumo", "analise", "meses", "transacoes"]),
      );
    }
  });

  it("excluir categoria tambem invalida orcamentos (CASCADE das metas)", () => {
    expect(conjunto("excluir_categoria")).toEqual(
      new Set(["categorias", "regras", "resumo", "analise", "meses", "transacoes", "orcamentos"]),
    );
  });

  it("metas invalidam orcamentos e analise (metas/insights do Painel)", () => {
    for (const m of ["definir_orcamento", "remover_orcamento"] as const) {
      expect(conjunto(m)).toEqual(new Set(["orcamentos", "analise"]));
    }
    expect(chaves.analise("2026-01-01", "2026-03-31")).toEqual([
      "analise",
      "2026-01-01",
      "2026-03-31",
    ]);
  });

  it("reprocessar invalida analise", () => {
    expect(conjunto("reprocessar").has("analise")).toBe(true);
  });

  it("mudar fontes de noticias invalida fontes, manchetes e o resumo do dia", () => {
    for (const m of ["criar_fonte", "atualizar_fonte", "remover_fonte"] as const) {
      expect(conjunto(m)).toEqual(new Set(["fontesnoticias", "noticias", "briefing"]));
    }
  });

  it("toda raiz invalidada existe e cada chave e um prefixo de 1 elemento", () => {
    for (const mutacao of Object.keys(INVALIDACOES) as Gatilho[]) {
      for (const chave of chavesInvalidadas(mutacao)) {
        expect(chave).toHaveLength(1);
        expect(RAIZES).toContain(chave[0]);
      }
    }
  });
});

describe("cache exclusivo de admin", () => {
  it("perder o papel de admin remove pessoas e convites (raizes existentes)", () => {
    expect(chavesSoAdmin()).toEqual([["pessoas"], ["convites"]]);
    for (const [raiz] of chavesSoAdmin()) {
      expect(RAIZES).toContain(raiz);
    }
  });
});

describe("politica de polling", () => {
  const t = (status: StatusTarefa) => ({ status });

  it("tarefas: 3 s enquanto houver pendente/processando, senao para", () => {
    expect(intervaloTarefas([t("pendente")])).toBe(INTERVALO_TAREFAS_MS);
    expect(intervaloTarefas([t("concluida"), t("processando")])).toBe(3_000);
    expect(intervaloTarefas([t("concluida"), t("falhou")])).toBe(false);
    expect(intervaloTarefas([])).toBe(false);
    expect(intervaloTarefas(undefined)).toBe(false);
    expect(haTarefasAtivas([t("falhou")])).toBe(false);
  });

  it("saude: 30 s; 3 s enquanto houver fila", () => {
    expect(intervaloSaude(undefined)).toBe(INTERVALO_SAUDE_MS);
    expect(intervaloSaude({ tarefas_pendentes: 0 })).toBe(30_000);
    expect(intervaloSaude({ tarefas_pendentes: 4 })).toBe(3_000);
  });
});
