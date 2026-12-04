/**
 * Preferencias locais de interface (RNF-01: o `localStorage` guarda SO preferencias de UI).
 *
 * Mesmo padrao de tema.ts: armazenamento injetado, toda leitura/gravacao tolera falha e valor
 * desconhecido vira o padrao. `CHAVES_LOCAIS` e a lista branca de chaves que o site pode
 * gravar; nada fora dela entra no `localStorage`.
 *
 * O script `public/tema-inicial.js` repete CHAVE_MENU e os estados do menu para aplicar
 * `data-menu` antes da 1a pintura (CSP sem script inline). Um teste garante a sincronia.
 */

import { type ArmazenamentoTema, CHAVE_TEMA } from "./tema";

/** Subconjunto de `Storage` usado por qualquer preferencia local. */
export type ArmazenamentoLocal = ArmazenamentoTema;

/** Estado da barra lateral no PC (>= 1024 px). Abaixo disso nao muda nada. */
export const ESTADOS_MENU = ["expandido", "recolhido"] as const;

export type EstadoMenu = (typeof ESTADOS_MENU)[number];

export const MENU_PADRAO: EstadoMenu = "expandido";

export const CHAVE_MENU = "assistente.menu";

/** Cartao "Primeiros passos" do Painel: so grava o valor `dispensado` (RF-06). */
export const CHAVE_BOAS_VINDAS = "assistente.boas-vindas";

export const BOAS_VINDAS_DISPENSADO = "dispensado";

/** Lista branca: as UNICAS chaves de `localStorage` do site. */
export const CHAVES_LOCAIS = [CHAVE_TEMA, CHAVE_MENU, CHAVE_BOAS_VINDAS] as const;

export type ChaveLocal = (typeof CHAVES_LOCAIS)[number];

export function ehChaveLocal(valor: unknown): valor is ChaveLocal {
  return typeof valor === "string" && (CHAVES_LOCAIS as readonly string[]).includes(valor);
}

export function ehEstadoMenu(valor: unknown): valor is EstadoMenu {
  return typeof valor === "string" && (ESTADOS_MENU as readonly string[]).includes(valor);
}

/** Le uma preferencia; falha, ausencia ou valor invalido devolvem `padrao`. */
export function lerPreferencia<T extends string>(
  armazenamento: ArmazenamentoLocal | null | undefined,
  chave: ChaveLocal,
  valido: (valor: unknown) => valor is T,
  padrao: T,
): T {
  if (armazenamento == null || !ehChaveLocal(chave)) {
    return padrao;
  }
  try {
    const valor = armazenamento.getItem(chave);
    return valido(valor) ? valor : padrao;
  } catch {
    return padrao;
  }
}

/**
 * Grava uma preferencia. Recusa chave fora de CHAVES_LOCAIS. Devolve `false` (sem lancar)
 * se nao der para gravar.
 */
export function gravarPreferencia(
  armazenamento: ArmazenamentoLocal | null | undefined,
  chave: ChaveLocal,
  valor: string,
): boolean {
  if (armazenamento == null || !ehChaveLocal(chave)) {
    return false;
  }
  try {
    armazenamento.setItem(chave, valor);
    return true;
  } catch {
    return false;
  }
}

export function lerPreferenciaMenu(armazenamento: ArmazenamentoLocal | null | undefined) {
  return lerPreferencia(armazenamento, CHAVE_MENU, ehEstadoMenu, MENU_PADRAO);
}

export function gravarPreferenciaMenu(
  armazenamento: ArmazenamentoLocal | null | undefined,
  menu: EstadoMenu,
): boolean {
  return ehEstadoMenu(menu) && gravarPreferencia(armazenamento, CHAVE_MENU, menu);
}

function ehDispensado(valor: unknown): valor is typeof BOAS_VINDAS_DISPENSADO {
  return valor === BOAS_VINDAS_DISPENSADO;
}

/** `true` se o usuario dispensou o cartao "Primeiros passos" neste navegador. */
export function boasVindasDispensadas(armazenamento: ArmazenamentoLocal | null | undefined) {
  return lerPreferencia(armazenamento, CHAVE_BOAS_VINDAS, ehDispensado, "") !== "";
}

export function dispensarBoasVindas(armazenamento: ArmazenamentoLocal | null | undefined): boolean {
  return gravarPreferencia(armazenamento, CHAVE_BOAS_VINDAS, BOAS_VINDAS_DISPENSADO);
}
