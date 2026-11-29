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

| Comando                        | O que faz                                                    |
| ------------------------------ | ------------------------------------------------------------ |
| `npm run check`                | contrato (`gerar:api -- --check`) + `tsc --noEmit` + `biome` |
| `npm test`                     | Vitest (núcleo, componentes, hooks, MSW, axe)                |
| `npm run test:watch`           | Vitest em modo observação                                    |
| `npm run build`                | tipos + build de produção em `dist/`                         |
| `npm run preview`              | serve o `dist/` em `127.0.0.1:4173`                          |
| `npm run gerar:api`            | gera `src/nucleo/api/schema.d.ts` a partir de `openapi.json` |
| `npm run gerar:api -- --check` | falha se `schema.d.ts` estiver desatualizado                 |

`npx biome check --write .` corrige a formatação. O pre-commit da raiz roda `check` e
`test` só quando algo em `frontend/` muda.

## Contrato com o backend

`openapi.json` é gerado pelo backend sem subir servidor; `schema.d.ts` é gerado dele
(`openapi-typescript`, saída determinística, ignorado pelo Biome). Ao mudar uma rota:

```sh
cd backend  && .venv/Scripts/python scripts/exportar_openapi.py   # atualiza frontend/openapi.json
cd frontend && npm run gerar:api                                   # atualiza schema.d.ts
```

Comite os dois arquivos. `exportar_openapi.py --verificar` e `npm run gerar:api -- --check`
(dentro de `npm run check`) falham se algum estiver velho. As funções de
`nucleo/api/endpoints.ts` usam esses tipos: mudança incompatível quebra o `tsc`.
Chaves de cache, invalidação e polling ficam em `nucleo/estado/` (dados puros); os hooks
de `ui/hooks/` só adaptam isso ao TanStack Query.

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
