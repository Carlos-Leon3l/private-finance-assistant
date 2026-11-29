# frontend/

Site do assistente financeiro (React 18 + Vite + TypeScript `strict`). Fala com a API
local apenas por `/api/v1` (mesma origem); nenhum dado financeiro fica no navegador.

## Como rodar

```sh
cd frontend
npm install
npm run dev        # http://127.0.0.1:5173 (proxy /api -> http://127.0.0.1:8000)
```

A API precisa estar rodando em `127.0.0.1:8000` (veja `backend/`). Abra o site por
`127.0.0.1`, não por outro IP: a API recusa outras origens.

| Comando              | O que faz                                          |
| -------------------- | -------------------------------------------------- |
| `npm run check`      | `tsc --noEmit` + `biome check` (lint e formatação) |
| `npm test`           | Vitest (núcleo, componentes, MSW, axe)             |
| `npm run test:watch` | Vitest em modo observação                          |
| `npm run build`      | tipos + build de produção em `dist/`               |
| `npm run preview`    | serve o `dist/` em `127.0.0.1:4173`                |

`npx biome check --write .` corrige a formatação. O pre-commit da raiz roda `check` e
`test` só quando algo em `frontend/` muda.

## Camadas

```
src/
  nucleo/   TypeScript puro: domínio (dinheiro, datas), cliente da API, regras
  estilo/   CSS puro (tokens, temas, base)
  ui/       React: app/ (rotas, provedores), telas, componentes, hooks
  main.tsx  único ponto que liga núcleo + estilo + ui (e lê a config do Vite)
tests/
  nucleo/   testes sem React
  ui/       componentes + axe
```

**Regra: `nucleo/` não importa framework.** Nada de `react*`, `@tanstack/*`, `vite*`,
`virtual:*`, `import.meta`, nem `ui/`/`estilo/`. `estilo/` só tem `.css`. A regra é
verificada por `tests/nucleo/fronteira.test.ts` e por `noRestrictedImports` no
`biome.json`. Trocar React/Vite = reescrever `ui/`, `main.tsx` e a config de build.

Dinheiro é sempre centavos inteiros (`formatarCentavos`) e datas da API são datas civis
`AAAA-MM-DD` (nunca `new Date("AAAA-MM-DD")`).
