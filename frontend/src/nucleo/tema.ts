/**
 * Preferencia de tema (RF-01), independente de framework.
 *
 * O armazenamento e injetado (nada de `window`/`localStorage` aqui): qualquer UI passa o seu,
 * e os testes passam um falso. Toda leitura/gravacao tolera falha (modo privado, cota cheia,
 * `SecurityError` ao acessar `localStorage`): sem armazenamento o tema segue o sistema.
 *
 * O script `public/tema-inicial.js` repete CHAVE_TEMA e a lista de temas para aplicar a escolha
 * antes da 1a pintura (CSP sem script inline). Um teste garante que os dois nao divergem.
 */

export const TEMAS = ["sistema", "claro", "escuro", "bege"] as const;

/** Escolha do usuario. "sistema" segue `prefers-color-scheme` (claro ou escuro). */
export type Tema = (typeof TEMAS)[number];

/** Tema que de fato esta na tela. */
export type TemaEfetivo = Exclude<Tema, "sistema">;

export const TEMA_PADRAO: Tema = "sistema";

/**
 * Chave do tema no `localStorage`. A lista branca completa de chaves (RNF-01: so preferencias
 * de UI) e `CHAVES_LOCAIS`, em preferencias.ts.
 */
export const CHAVE_TEMA = "assistente.tema";

export const ROTULOS_TEMA: Readonly<Record<Tema, string>> = {
  sistema: "Seguir o sistema",
  claro: "Claro",
  escuro: "Escuro",
  bege: "Bege",
};

/** Subconjunto de `Storage` que o nucleo usa. */
export interface ArmazenamentoTema {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
}

export function ehTema(valor: unknown): valor is Tema {
  return typeof valor === "string" && (TEMAS as readonly string[]).includes(valor);
}

/**
 * Obtem o armazenamento sem deixar a excecao escapar: `acessar` pode lancar (ex.: ler
 * `window.localStorage` com cookies bloqueados). Devolve `null` se nao houver.
 */
export function obterArmazenamento(
  acessar: () => ArmazenamentoTema | null | undefined,
): ArmazenamentoTema | null {
  try {
    return acessar() ?? null;
  } catch {
    return null;
  }
}

/** Le a preferencia gravada; qualquer falha ou valor desconhecido vira "sistema". */
export function lerPreferenciaTema(armazenamento: ArmazenamentoTema | null | undefined): Tema {
  if (armazenamento == null) {
    return TEMA_PADRAO;
  }
  try {
    const valor = armazenamento.getItem(CHAVE_TEMA);
    return ehTema(valor) ? valor : TEMA_PADRAO;
  } catch {
    return TEMA_PADRAO;
  }
}

/** Grava a preferencia. Devolve `false` (sem lancar) se nao der para gravar. */
export function gravarPreferenciaTema(
  armazenamento: ArmazenamentoTema | null | undefined,
  tema: Tema,
): boolean {
  if (armazenamento == null || !ehTema(tema)) {
    return false;
  }
  try {
    armazenamento.setItem(CHAVE_TEMA, tema);
    return true;
  } catch {
    return false;
  }
}

/** Resolve o tema que vai para a tela. `sistemaEscuro` = `prefers-color-scheme: dark`. */
export function resolverTema(tema: Tema, sistemaEscuro: boolean): TemaEfetivo {
  if (tema === "sistema") {
    return sistemaEscuro ? "escuro" : "claro";
  }
  return tema;
}

/** Proximo tema na ordem de TEMAS (para um botao de alternar). */
export function proximoTema(tema: Tema): Tema {
  const i = TEMAS.indexOf(tema);
  return TEMAS[(i + 1) % TEMAS.length] ?? TEMA_PADRAO;
}
