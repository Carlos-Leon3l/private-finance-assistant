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
| `npm test`                     | Vitest (núcleo, componentes, hooks, PWA, MSW, axe)           |
| `npm run test:watch`           | Vitest em modo observação                                    |
| `npm run build`                | tipos + build de produção + `sw.js` e orçamento em `dist/`   |
| `npm run e2e`                  | Playwright ponta a ponta contra a API real com banco limpo   |
| `npm run preview`              | serve o `dist/` em `127.0.0.1:4173`                          |
| `npm run gerar:api`            | gera `src/nucleo/api/schema.d.ts` a partir de `openapi.json` |
| `npm run gerar:api -- --check` | falha se `schema.d.ts` estiver desatualizado                 |
| `npm run gerar:icones`         | gera os ícones determinísticos do PWA em `public/icones/`    |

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
  estilo/   CSS puro (fontes, tokens, temas, movimento, base)
  ui/       React: app/ (casca, rotas, tema, menu, prancha), telas/, componentes/, graficos/, hooks/
  main.tsx  único ponto que liga núcleo + estilo + ui (e lê a config do Vite)
tests/
  nucleo/   testes sem React
  estilo/   tokens: contraste AA, temperatura dos temas, fontes
  ui/       casca, prancha, componentes + axe (3 temas)
```

**Regra: `nucleo/` não importa framework.** Nada de `react*`, `@tanstack/*`, `vite*`,
`virtual:*`, `import.meta`, nem `ui/`/`estilo/`. `estilo/` só tem `.css`. A regra é
verificada por `tests/nucleo/fronteira.test.ts` e por `noRestrictedImports` no
`biome.json`. Trocar React/Vite = reescrever `ui/`, `main.tsx` e a config de build.

Dinheiro é sempre centavos inteiros (`formatarCentavos`) e datas da API são datas civis
`AAAA-MM-DD` (nunca `new Date("AAAA-MM-DD")`).

## Prancha de estilo (`/estilo`)

A prancha mostra tipografia, a paleta dos 3 temas lado a lado, todos os componentes em
todos os estados e os 2 gráficos com valores **falsos**. Não precisa da API:

```sh
cd frontend
npm run dev        # abra http://127.0.0.1:5173/estilo
```

A rota só existe em dev (`import.meta.env.DEV`): no `npm run build` ela some, e o build
falha se algo de `ui/app/prancha/` entrar no pacote.

## Temas

Três temas + "seguir o sistema" (padrão): **claro** (papel branco quente, tinta quase
preta), **escuro** (grafite quente em camadas de luminosidade; sem preto puro, sem azul,
sem brilho) e **bege** (creme/sépia, tinta marrom, pouca luz azul para a noite).

- `src/estilo/tokens.css`: escala tipográfica, espaços, raios, sombras, durações.
- `src/estilo/temas.css`: cores semânticas por tema em `[data-tema="claro|escuro|bege"]`
  (vale no `<html>` ou em qualquer elemento). Sem `data-tema` ou com `data-tema="sistema"`,
  o CSS segue `prefers-color-scheme`. Use só os tokens (`var(--cor-texto)`, …), nunca hex.
- `src/estilo/fontes.css`: Newsreader (títulos e números) + Atkinson Hyperlegible Next
  (texto), servidas do próprio site (`@fontsource`, só woff2 latin, 2 pesos cada).
- `src/nucleo/tema.ts` e `src/nucleo/preferencias.ts`: leitura/gravação das preferências de
  interface (armazenamento injetado, tudo em `try/catch`). As únicas chaves permitidas no
  `localStorage` (`CHAVES_LOCAIS`) são `assistente.tema` e `assistente.menu`.

**Sem "flash" com CSP estrita.** A CSP do backend proíbe script inline
(`script-src 'self'`), então a escolha salva é aplicada por `public/tema-inicial.js`: um
arquivo externo pequeno, carregado de forma **síncrona** (sem `type="module"`, sem
`defer`) no `<head>` do `index.html`. Ele roda antes da 1ª pintura, só lê
`localStorage` e põe `data-tema` no `<html>`; com `localStorage` bloqueado não faz nada e
o tema segue o sistema. Se mudar a chave ou os nomes dos temas, mude também esse arquivo
(`tests/nucleo/tema.test.ts` confere os dois).

Testes automáticos dos tokens (`tests/estilo/`): contraste WCAG AA nos 3 temas (texto,
texto suave, entrada/saída/alerta ≥ 4,5:1 sobre fundo e superfícies; séries de gráfico,
eixo/hachura da lacuna, foco e bordas de controle ≥ 3:1), bege sem azul dominante
(B < R, inclusive nas séries), escuro sem preto puro e sem superfície azulada
(B ≤ R + 8; séries com B ≤ R + 40), e fontes com algarismos tabulares (`tnum`).

As 8 cores de série são **quentes e sem azul** em todos os temas (terracota, verde, vinho,
ocre, malva, laranja, oliva, rosa), em ordem fixa: vizinhas com ΔE OKLab ≥ 8 sob
protanopia/deuteranopia e ≥ 15 com visão normal (método da skill `dataviz`, também
testado). Gráfico de série única usa a série 1 (terracota).

Avisos rápidos (toasts) entram na região viva `role="status"` que a casca monta vazia
(`useAvisos().mostrar(...)` em `ui/app/avisos.tsx`), para o leitor de tela anunciá-los.

## Orçamento

`npm run build` falha se o JS inicial (entrada + imports estáticos) passar de 180 KB
gzip (plugin `orcamento-js-inicial` no `vite.config.ts`). Telas e prancha são `lazy`.
