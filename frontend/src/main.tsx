/**
 * Unico ponto que liga nucleo + estilo + ui.
 * Trocar React/Vite = reescrever ui/ e este arquivo; nucleo/ e estilo/ ficam.
 */
import "./estilo/fontes.css";
import "./estilo/tokens.css";
import "./estilo/temas.css";
import "./estilo/base.css";
import "./estilo/movimento.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BASE_API_PADRAO, criarCliente } from "./nucleo";
import { App } from "./ui/app/App";
import { iniciarServiceWorker } from "./ui/app/pwa";

const cliente = criarCliente({ baseUrl: import.meta.env.VITE_API_BASE ?? BASE_API_PADRAO });
const pwa = import.meta.env.PROD ? iniciarServiceWorker() : undefined;

const raiz = document.getElementById("raiz");
if (raiz === null) {
  throw new Error("elemento #raiz ausente em index.html");
}

createRoot(raiz).render(
  <StrictMode>
    <App cliente={cliente} pwa={pwa} />
  </StrictMode>,
);
