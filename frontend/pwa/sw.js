/*
 * Service worker do site (RF-08). Modelo: o build (pwa/plugin.ts) troca as duas constantes
 * abaixo pela versao do build e pela lista do shell estatico, e grava `dist/sw.js`.
 *
 * Regras (RNF-01/02: nada financeiro no navegador):
 * - Cache Storage guarda SO o shell estatico listado em SHELL (html, JS, CSS, fontes,
 *   icones, manifest), gravado de uma vez na instalacao. Nunca ha `cache.put` em tempo de
 *   execucao: nenhuma resposta dinamica entra no cache.
 * - `/api`, `/docs`, `/redoc` e `/openapi.json` (em qualquer caixa) e outros hosts:
 *   o SW nem responde (NetworkOnly: vai direto a rede, como se ele nao existisse).
 * - Navegacao: rede primeiro (index.html sempre fresco); sem rede/API desligada, o
 *   index.html do cache abre o shell, que mostra "sem conexao".
 * - Atualizacao: o SW novo espera; a pagina mostra "nova versao disponivel" e, se o usuario
 *   pedir, manda a mensagem "atualizar" (skipWaiting). Caches de versoes antigas saem no
 *   `activate`.
 */
const VERSAO = "dev";
const SHELL = [];

const PREFIXO_CACHE = "assistente-shell-";
const CACHE = PREFIXO_CACHE + VERSAO;
const RESERVADOS = ["/api", "/docs", "/redoc", "/openapi.json"];
const NO_SHELL = new Set(SHELL);

function reservado(caminho) {
  const c = caminho.toLowerCase();
  return RESERVADOS.some((p) => c === p || c.startsWith(`${p}/`));
}

self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      // `reload`: ignora o cache HTTP para nao gravar uma copia velha do index.html.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((nome) => nome.startsWith(PREFIXO_CACHE) && nome !== CACHE)
            .map((nome) => caches.delete(nome)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (evento) => {
  if (evento.data === "atualizar") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") {
    return;
  }
  const url = new URL(pedido.url);
  if (url.origin !== self.location.origin || reservado(url.pathname)) {
    return; // NetworkOnly
  }
  if (pedido.mode === "navigate") {
    evento.respondWith(
      fetch(pedido).catch(() =>
        caches
          .open(CACHE)
          .then((cache) => cache.match("/index.html"))
          .then((resposta) => resposta || Response.error()),
      ),
    );
    return;
  }
  if (NO_SHELL.has(url.pathname)) {
    evento.respondWith(
      caches
        .open(CACHE)
        .then((cache) => cache.match(url.pathname))
        .then((resposta) => resposta || fetch(pedido)),
    );
  }
});
