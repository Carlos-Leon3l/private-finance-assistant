/*
 * Aplica tema e menu salvos ANTES da 1a pintura (sem "flash").
 * Arquivo externo e sincrono porque a CSP do backend proibe script inline (script-src 'self').
 * Mantenha chaves, listas e cores em sincronia com src/nucleo/tema.ts, preferencias.ts e
 * src/ui/app/cor-da-barra.ts (testes verificam). Sem valor salvo, nao faz nada: o CSS e as
 * <meta name="theme-color"> seguem prefers-color-scheme e o menu fica expandido.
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
    const cores = { claro: "#faf8f4", escuro: "#1d1b19", bege: "#f2e8d5" };
    if (Object.hasOwn(cores, tema) && documento.querySelectorAll) {
      const cor = cores[tema];
      for (const meta of documento.querySelectorAll('meta[name="theme-color"]')) {
        meta.content = cor;
      }
    }
  } catch {
    // localStorage bloqueado (modo privado, cookies desligados): segue o padrao.
  }
})(window, document);
