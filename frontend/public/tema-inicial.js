/*
 * Aplica tema e menu salvos ANTES da 1a pintura (sem "flash").
 * Arquivo externo e sincrono porque a CSP do backend proibe script inline (script-src 'self').
 * Mantenha chaves e listas em sincronia com src/nucleo/tema.ts e preferencias.ts (um teste
 * verifica). Sem valor salvo, nao faz nada: o CSS segue prefers-color-scheme e menu expandido.
 */
((janela, documento) => {
  try {
    const raiz = documento.documentElement;
    const tema = janela.localStorage.getItem("assistente.tema");
    if (tema === "claro" || tema === "escuro" || tema === "bege" || tema === "sistema") {
      raiz.dataset.tema = tema;
    }
    const menu = janela.localStorage.getItem("assistente.menu");
    if (menu === "expandido" || menu === "recolhido") {
      raiz.dataset.menu = menu;
    }
  } catch {
    // localStorage bloqueado (modo privado, cookies desligados): segue o padrao.
  }
})(window, document);
