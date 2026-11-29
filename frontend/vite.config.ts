import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev: 127.0.0.1:5173 com proxy /api -> API local (mesma origem para o navegador, RNF-02).
// Build: sem scripts inline (CSP do backend) e sem nenhuma URL externa (RNF-01).
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    // Nunca embutir assets como data: dentro do JS/CSS e nunca gerar script inline.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
  },
});
