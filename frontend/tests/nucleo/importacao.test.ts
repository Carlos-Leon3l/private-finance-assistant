import { describe, expect, it } from "vitest";
import {
  AVISO_IA_OFFLINE,
  descricaoDesfazer,
  formatarInstante,
  formatarTamanho,
  formatoDoNome,
  LIMITE_UPLOAD_BYTES,
  linhasResumo,
  maisRecentesPrimeiro,
  mensagemErroImportacao,
  progressoFila,
  quantidade,
  rotuloConta,
  TITULO_JA_IMPORTADO,
  temErros,
  textoResultado,
  validarArquivo,
  validarFormulario,
} from "../../src/nucleo/dominio/importacao";

const CONTAGENS = {
  total: 12,
  novas: 10,
  duplicadas: 2,
  possiveis_duplicatas: 1,
  classificadas_por_regra: 4,
  enfileiradas: 6,
};

describe("formatoDoNome", () => {
  it.each([
    ["extrato.ofx", "ofx"],
    ["EXTRATO.OFX", "ofx"],
    ["pasta/sub/conta.CSV", "csv"],
    ["C:\\x\\conta.csv", "csv"],
    ["arquivo.ofx.exe", null],
    ["semextensao", null],
    ["planilha.xlsx", null],
    [".csv.txt", null],
  ])("%s -> %s", (nome, esperado) => {
    expect(formatoDoNome(nome)).toBe(esperado);
  });
});

describe("validarArquivo", () => {
  it("aceita ofx/csv ate 5 MB (inclusive)", () => {
    expect(validarArquivo({ nome: "a.ofx", tamanho: 10 })).toEqual({ ok: true, formato: "ofx" });
    expect(validarArquivo({ nome: "a.csv", tamanho: LIMITE_UPLOAD_BYTES })).toEqual({
      ok: true,
      formato: "csv",
    });
  });

  it("recusa extensao errada, vazio e acima de 5 MB, sem repetir o nome", () => {
    const exe = validarArquivo({ nome: "segredo-banco.exe", tamanho: 10 });
    const vazio = validarArquivo({ nome: "segredo-banco.ofx", tamanho: 0 });
    const grande = validarArquivo({ nome: "segredo-banco.csv", tamanho: LIMITE_UPLOAD_BYTES + 1 });
    for (const r of [exe, vazio, grande]) {
      expect(r.ok).toBe(false);
      expect(r.ok ? "" : r.erro).not.toContain("segredo");
    }
    expect(exe.ok ? "" : exe.erro).toMatch(/\.ofx ou \.csv/);
    expect(vazio.ok ? "" : vazio.erro).toMatch(/vazio/);
    expect(grande.ok ? "" : grande.erro).toMatch(/5 MB/);
  });
});

describe("formatarTamanho", () => {
  it.each([
    [0, "0 bytes"],
    [1, "1 byte"],
    [812, "812 bytes"],
    [1024, "1 KB"],
    [34_900, "34 KB"],
    [5 * 1024 * 1024, "5 MB"],
    [Math.round(4.2 * 1024 * 1024), "4,2 MB"],
  ])("%i -> %s", (bytes, texto) => {
    expect(formatarTamanho(bytes)).toBe(texto);
  });
});

describe("validarFormulario", () => {
  it("OFX nao exige perfil nem apelido", () => {
    const erros = validarFormulario({ formato: "ofx", perfil: "", apelido: "" });
    expect(temErros(erros)).toBe(false);
  });

  it("CSV exige perfil e apelido (espacos nao contam)", () => {
    const erros = validarFormulario({ formato: "csv", perfil: " ", apelido: "  " });
    expect(erros.perfil).toMatch(/perfil/);
    expect(erros.apelido).toMatch(/apelido/);
    expect(temErros(validarFormulario({ formato: "csv", perfil: "banco", apelido: "CC" }))).toBe(
      false,
    );
  });

  it("apelido acima de 64 caracteres e recusado", () => {
    const erros = validarFormulario({ formato: "ofx", perfil: "", apelido: "x".repeat(65) });
    expect(erros.apelido).toMatch(/64/);
  });
});

describe("mensagemErroImportacao", () => {
  it("413 e 415 apontam o arquivo", () => {
    expect(mensagemErroImportacao({ status: 413, codigo: "x", mensagem: "m" })).toEqual({
      mensagem: expect.stringMatching(/5 MB/),
      campo: "arquivo",
    });
    expect(mensagemErroImportacao({ status: 415, codigo: "x", mensagem: "m" }).mensagem).toMatch(
      /\.ofx ou \.csv/,
    );
  });

  it("422 extrato_invalido cita linha e coluna", () => {
    const r = mensagemErroImportacao({
      status: 422,
      codigo: "extrato_invalido",
      mensagem: "m",
      linha: 7,
      coluna: "valor",
    });
    expect(r.campo).toBe("arquivo");
    expect(r.mensagem).toContain("linha 7");
    expect(r.mensagem).toContain("coluna “valor”");
  });

  it("409 tem mensagem propria em portugues", () => {
    const r = mensagemErroImportacao({ status: 409, codigo: "conflito", mensagem: "Conflito." });
    expect(r.mensagem).toMatch(/conflito com uma importação/);
    expect(r.campo).toBeUndefined();
  });

  it("perfil_invalido aponta o campo perfil; desconhecido usa a mensagem do cliente", () => {
    expect(
      mensagemErroImportacao({ status: 422, codigo: "perfil_invalido", mensagem: "m" }).campo,
    ).toBe("perfil");
    expect(
      mensagemErroImportacao({ status: 500, codigo: "erro_interno", mensagem: "Erro interno." }),
    ).toEqual({ mensagem: "Erro interno." });
    expect(
      mensagemErroImportacao({ status: 422, codigo: "arquivo_vazio", mensagem: "m" }).mensagem,
    ).toMatch(/vazio/);
  });
});

describe("resumo", () => {
  it("linhas na ordem: novas, duplicadas, possiveis, regra, fila", () => {
    expect(linhasResumo(CONTAGENS).map((l) => [l.chave, l.valor])).toEqual([
      ["novas", 10],
      ["duplicadas", 2],
      ["possiveis_duplicatas", 1],
      ["classificadas_por_regra", 4],
      ["enfileiradas", 6],
    ]);
  });

  it("ja_importado vira 'Este arquivo ja foi importado'", () => {
    expect(textoResultado({ ...CONTAGENS, ja_importado: true }).titulo).toBe(TITULO_JA_IMPORTADO);
    expect(TITULO_JA_IMPORTADO).toBe("Este arquivo já foi importado");
    const novo = textoResultado({ ...CONTAGENS, ja_importado: false });
    expect(novo.titulo).toBe("Extrato importado");
    expect(novo.descricao).toBe("12 transações lidas no arquivo.");
  });

  it("quantidade no singular e plural, com milhar pt-BR", () => {
    expect(quantidade(1, "nova", "novas")).toBe("1 nova");
    expect(quantidade(0, "nova", "novas")).toBe("0 novas");
    expect(quantidade(1234, "nova", "novas")).toBe("1.234 novas");
  });
});

describe("progressoFila", () => {
  const t = (status: "pendente" | "processando" | "concluida" | "falhou", itens = 10) => ({
    status,
    itens,
  });

  it("sem tarefas: inativa e sem porcentagem", () => {
    expect(progressoFila(undefined)).toEqual({
      aguardando: 0,
      lotesComFalha: 0,
      ativa: false,
      porcentagem: null,
    });
  });

  it("soma itens pendentes/processando e conta falhas", () => {
    const p = progressoFila([t("pendente"), t("processando", 5), t("concluida"), t("falhou")]);
    expect(p).toEqual({ aguardando: 15, lotesComFalha: 1, ativa: true, porcentagem: null });
  });

  it("porcentagem com base nas enfileiradas da importacao (limitada a 0..100)", () => {
    expect(progressoFila([t("pendente", 25)], 100).porcentagem).toBe(75);
    expect(progressoFila([t("pendente", 300)], 100).porcentagem).toBe(0);
    expect(progressoFila([], 100).porcentagem).toBe(100);
    expect(progressoFila([], 0).porcentagem).toBeNull();
  });

  it("aviso de IA offline menciona o LM Studio", () => {
    expect(AVISO_IA_OFFLINE).toContain(
      "a classificação continua quando o LM Studio estiver ligado",
    );
  });
});

describe("historico", () => {
  it("formata instante no fuso pedido", () => {
    expect(formatarInstante("2026-11-28T02:30:00+00:00", "America/Sao_Paulo")).toBe(
      "27/11/2026, 23:30",
    );
    expect(formatarInstante("2026-11-28T02:30:00+00:00", "UTC")).toBe("28/11/2026, 02:30");
    expect(formatarInstante("nao-e-data")).toBe("");
  });

  it("ordena da mais recente para a mais antiga", () => {
    expect(maisRecentesPrimeiro([{ id: 2 }, { id: 9 }, { id: 5 }]).map((i) => i.id)).toEqual([
      9, 5, 2,
    ]);
  });

  it("rotulo da conta: apelido, senao banco + final", () => {
    const base = { id: 1, banco: "Banco Fictício", numero_mascarado: "***12", apelido: null };
    expect(rotuloConta({ ...base, apelido: "Corrente" })).toBe("Corrente");
    expect(rotuloConta(base)).toBe("Banco Fictício ***12");
    expect(rotuloConta({ ...base, numero_mascarado: null })).toBe("Banco Fictício");
    expect(rotuloConta(undefined)).toBe("Conta");
  });

  it("descricao do desfazer diz quantas saem e que nao tem volta", () => {
    expect(descricaoDesfazer({ novas: 1 })).toMatch(/^1 transação importada sai/);
    expect(descricaoDesfazer({ novas: 3 })).toMatch(/não pode ser desfeito/);
  });
});
