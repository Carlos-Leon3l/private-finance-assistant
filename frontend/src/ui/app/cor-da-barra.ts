import type { Tema, TemaEfetivo } from "../../nucleo";

/**
 * Cor da barra do navegador/app instalado (`<meta name="theme-color">`) por tema: e o
 * `--cor-fundo` de cada tema (src/estilo/temas.css). public/tema-inicial.js repete estes
 * valores para acertar a barra antes da 1a pintura; um teste garante que nao divergem
 * (nem do CSS, nem do manifest).
 */
export const COR_DA_BARRA: Readonly<Record<TemaEfetivo, string>> = {
  claro: "#faf8f4",
  escuro: "#1d1b19",
  bege: "#f2e8d5",
};

/**
 * Atualiza as `<meta name="theme-color">` do index.html. Tema escolhido: todas ficam com a
 * cor dele. "sistema": cada uma volta a cor do seu `media` (claro/escuro), e o navegador
 * escolhe pela preferencia do sistema.
 */
export function aplicarCorDaBarra(tema: Tema, documento: Document = document): void {
  const metas = documento.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  for (const meta of metas) {
    if (tema !== "sistema") {
      meta.content = COR_DA_BARRA[tema];
    } else {
      meta.content = /dark/.test(meta.media) ? COR_DA_BARRA.escuro : COR_DA_BARRA.claro;
    }
  }
}
