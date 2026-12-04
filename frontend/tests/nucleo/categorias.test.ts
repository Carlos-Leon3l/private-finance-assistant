import { describe, expect, it } from "vitest";
import type { Categoria, Regra } from "../../src/nucleo";
import {
  agruparPorTipo,
  compararCategorias,
  destinosParaExclusao,
  EXPLICACAO_PROTEGIDA,
  ehTipoCategoria,
  erroDoCampoDestino,
  erroDoCampoNome,
  linhasDeRegras,
  MENSAGEM_DESTINO_INVALIDO,
  MENSAGEM_NOME_DUPLICADO,
  MENSAGEM_NOME_INVALIDO,
  mensagemDeErro,
  pedeDestino,
  pedeRecarregarCategorias,
  permissoesCategoria,
  rotuloDestino,
  soCategoriasPadrao,
  todosOsDestinos,
} from "../../src/nucleo/dominio/categorias";

function cat(id: number, nome: string, extra: Partial<Categoria> = {}): Categoria {
  return {
    id,
    nome,
    tipo: "saida",
    ativa: true,
    padrao: false,
    protegida: false,
    investimento: false,
    ...extra,
  };
}

const erro = (status: number, codigo: string) => ({ status, codigo, mensagem: `msg ${codigo}` });

describe("agruparPorTipo", () => {
  it("sempre devolve os 3 grupos na ordem saida, entrada, neutra (mesmo vazios)", () => {
    const grupos = agruparPorTipo([cat(1, "Salário", { tipo: "entrada" })]);
    expect(grupos.map((g) => [g.tipo, g.rotulo, g.itens.length])).toEqual([
      ["saida", "Saídas", 0],
      ["entrada", "Entradas", 1],
      ["neutra", "Neutras", 0],
    ]);
  });

  it("ordena por nome em pt-BR (acento e caixa nao contam), ativas antes das inativas", () => {
    const grupos = agruparPorTipo([
      cat(1, "zebra"),
      cat(2, "Água", { ativa: false }),
      cat(3, "Educação"),
      cat(4, "abacate"),
      cat(5, "Academia", { ativa: false }),
    ]);
    expect(grupos[0]?.itens.map((c) => c.nome)).toEqual([
      "abacate",
      "Educação",
      "zebra",
      "Academia",
      "Água",
    ]);
  });

  it("nao altera o array recebido", () => {
    const original = [cat(2, "B"), cat(1, "A")];
    agruparPorTipo(original);
    expect(original.map((c) => c.id)).toEqual([2, 1]);
  });

  it("empate de nome desempata por id", () => {
    expect(compararCategorias(cat(2, "Mesmo"), cat(1, "mesmo"))).toBeGreaterThan(0);
  });
});

describe("estado so padrao e permissoes", () => {
  it("so padrao quando todas sao padrao (lista vazia tambem)", () => {
    expect(soCategoriasPadrao([cat(1, "A", { padrao: true })])).toBe(true);
    expect(soCategoriasPadrao([cat(1, "A", { padrao: true }), cat(2, "Minha")])).toBe(false);
    expect(soCategoriasPadrao([])).toBe(true);
  });

  it("protegida bloqueia renomear, desativar e excluir, com explicacao", () => {
    expect(permissoesCategoria({ protegida: true })).toEqual({
      renomear: false,
      alternarAtiva: false,
      excluir: false,
      motivo: EXPLICACAO_PROTEGIDA,
    });
    expect(permissoesCategoria({ protegida: false })).toEqual({
      renomear: true,
      alternarAtiva: true,
      excluir: true,
    });
  });

  it("ehTipoCategoria aceita so os 3 tipos", () => {
    expect(ehTipoCategoria("neutra")).toBe(true);
    expect(ehTipoCategoria("outro")).toBe(false);
  });
});

describe("destinosParaExclusao", () => {
  const todas = [
    cat(1, "Mercado"),
    cat(2, "Outros", { protegida: true, padrao: true }),
    cat(3, "Antiga", { ativa: false }),
    cat(4, "Salário", { tipo: "entrada" }),
    cat(5, "Investimentos", { tipo: "neutra" }),
  ];

  const ids = (lista: readonly Categoria[]) => lista.map((c) => c.id);

  it("todas as ativas diferentes da origem: mesmo tipo primeiro, outros tipos a parte", () => {
    const r = destinosParaExclusao(todas, { id: 1, tipo: "saida" });
    expect(ids(r.mesmoTipo)).toEqual([2]);
    expect(ids(r.outrosTipos)).toEqual([4, 5]);
    expect(ids(todosOsDestinos(r))).toEqual([2, 4, 5]);
  });

  it("sem nenhuma do mesmo tipo: so o grupo de outros tipos (ordem fixa de tipo, depois nome)", () => {
    const r = destinosParaExclusao(todas, { id: 5, tipo: "neutra" });
    expect(r.mesmoTipo).toEqual([]);
    expect(ids(r.outrosTipos)).toEqual([1, 2, 4]);
    expect(rotuloDestino(todas[3] as Categoria, true)).toBe("Salário (Entrada)");
    expect(rotuloDestino(todas[3] as Categoria, false)).toBe("Salário");
  });

  it("nenhuma ativa alem da origem: listas vazias", () => {
    const r = destinosParaExclusao([cat(1, "Única"), cat(2, "Off", { ativa: false })], {
      id: 1,
      tipo: "saida",
    });
    expect(todosOsDestinos(r)).toEqual([]);
  });

  it("recarregar a lista depois de destino recusado (422) ou origem sumida (404)", () => {
    expect(pedeRecarregarCategorias(erro(422, "categoria_invalida"))).toBe(true);
    expect(pedeRecarregarCategorias(erro(404, "nao_encontrado"))).toBe(true);
    expect(pedeRecarregarCategorias(erro(422, "categoria_protegida"))).toBe(false);
    expect(pedeRecarregarCategorias(erro(0, "rede"))).toBe(false);
  });
});

describe("linhasDeRegras", () => {
  const regra = (id: number, padrao: string, extra: Partial<Regra> = {}): Regra => ({
    id,
    padrao,
    sinal: "debito",
    categoria_id: 1,
    ativa: true,
    ...extra,
  });

  it("liga o nome da categoria e ordena ativas primeiro, depois por padrao", () => {
    const linhas = linhasDeRegras(
      [
        regra(1, "padaria"),
        regra(2, "academia", { ativa: false }),
        regra(3, "Ônibus"),
        regra(4, "farmacia", { categoria_id: 99 }),
      ],
      [cat(1, "Mercado")],
    );
    expect(linhas.map((l) => [l.regra.id, l.nomeCategoria])).toEqual([
      [4, "Categoria indisponível"],
      [3, "Mercado"],
      [1, "Mercado"],
      [2, "Mercado"],
    ]);
  });
});

describe("erros da API em portugues", () => {
  it("nome duplicado (409) e nome invalido (422) vao para o campo Nome", () => {
    expect(erroDoCampoNome(erro(409, "nome_duplicado"))).toBe(MENSAGEM_NOME_DUPLICADO);
    expect(erroDoCampoNome(erro(422, "categoria_invalida"))).toBe(MENSAGEM_NOME_INVALIDO);
    expect(erroDoCampoNome(erro(422, "validacao"))).toBe(MENSAGEM_NOME_INVALIDO);
    expect(erroDoCampoNome(erro(404, "nao_encontrado"))).toBeUndefined();
    expect(erroDoCampoNome(erro(0, "rede"))).toBeUndefined();
  });

  it("destino invalido (422) vai para o campo Mover para", () => {
    expect(erroDoCampoDestino(erro(422, "categoria_invalida"))).toBe(MENSAGEM_DESTINO_INVALIDO);
    expect(erroDoCampoDestino(erro(422, "categoria_protegida"))).toBeUndefined();
  });

  it("so 409 categoria_em_uso pede destino", () => {
    expect(pedeDestino(erro(409, "categoria_em_uso"))).toBe(true);
    expect(pedeDestino(erro(409, "nome_duplicado"))).toBe(false);
  });

  it("mensagens de tela: codigos conhecidos traduzidos; os demais usam a do cliente", () => {
    expect(mensagemDeErro(erro(422, "categoria_protegida"))).toMatch(/protegida/);
    expect(mensagemDeErro(erro(409, "categoria_em_uso"))).toMatch(/Escolha para onde/);
    expect(mensagemDeErro(erro(404, "nao_encontrado"))).toMatch(/não existe mais/);
    expect(mensagemDeErro(erro(500, "erro_interno"))).toBe("msg erro_interno");
  });
});
