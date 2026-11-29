/*
 * Aplica o tema salvo ANTES da 1a pintura (sem "flash").
 * Arquivo externo e sincrono porque a CSP do backend proibe script inline (script-src 'self').
 * Mantenha a chave e a lista em sincronia com src/nucleo/tema.ts (um teste verifica).
 * Sem tema salvo (ou "sistema"), nao faz nada: o CSS segue prefers-color-scheme.
 */
((janela, documento) => {
  try {
    const tema = janela.localStorage.getItem("assistente.tema");
    if (tema === "claro" || tema === "escuro" || tema === "bege" || tema === "sistema") {
      documento.documentElement.dataset.tema = tema;
    }
  } catch {
    // localStorage bloqueado (modo privado, cookies desligados): segue o sistema.
  }
})(window, document);
