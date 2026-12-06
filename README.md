# Assistente Financeiro Local

**Um jeito simples de entender para onde vai o seu dinheiro, sem entregar a sua vida financeira
para ninguém.**

## Por que este projeto existe

Quase todo mundo já terminou o mês sem saber direito o que aconteceu com o dinheiro. Os aplicativos
que resolvem isso costumam pedir acesso à conta do banco, guardar o extrato na nuvem de uma empresa
ou cobrar assinatura. Já a planilha feita à mão dá trabalho e acaba abandonada.

Este projeto nasceu de uma pergunta: **dá para ter um assistente financeiro inteligente que roda só
no meu computador?** A resposta virou este aplicativo.

## O objetivo

- **Saber, em segundos, como está o mês:** quanto entrou, quanto saiu, em que você mais gastou e se
  está **no vermelho** (gastando mais do que ganha).
- **Ver a evolução ao longo do tempo:** comparar meses, inclusive com extratos antigos e parciais,
  sem transformar meses sem extrato em zeros falsos.
- **Dar o mínimo de trabalho:** você baixa o extrato no site do banco e arrasta para o app. Uma
  inteligência artificial separa os gastos em categorias (mercado, transporte, contas, lazer…) e o
  sistema aprende com as suas correções.
- **Garantir soberania sobre os dados:** o app, o banco de dados e os extratos ficam no seu
  computador. Não há cadastro em serviço de terceiros, telemetria, servidor obrigatório de
  terceiros nem anúncios.
- **Servir várias pessoas, com privacidade entre elas:** cada pessoa entra com o próprio usuário e
  senha e vê só as próprias finanças. As contas ficam no seu computador.

## Como fica

O **Painel interativo** responde em um olhar: clique numa categoria ou num mês e todo o resto se
ajusta. As imagens usam extratos 100% fictícios.

<p align="center">
  <img src=".github/assets/painel-desktop-claro.png" alt="Painel no computador, tema claro: cartões de entradas, saídas, saldo e total investido, evolução mensal e metas por categoria" width="100%">
</p>

A tela **Mercado** reúne indicadores do Banco Central, a sua lista de ativos, um comparativo em
base 100 contra o CDI, manchetes e o resumo do dia. Na captura, cotações, indicadores e manchetes
são inventados.

<p align="center">
  <img src=".github/assets/mercado-desktop-claro.png" alt="Tela Mercado no computador, tema claro: cartões de Selic, CDI, IPCA e dólar PTAX, gráfico comparativo em base 100 com o Ibovespa destacado e o CDI como referência, resumo do dia, lista de ativos e manchetes fictícias" width="100%">
</p>

## Como funciona

Tudo roda no seu computador. O celular é opcional e só alcança o app pela sua rede privada do
Tailscale.

```mermaid
flowchart LR
    Voce["Você (no PC ou no celular)"]
    subgraph PC["Seu computador"]
        App["Assistente Financeiro (site + banco de dados)"]
        IA["IA local (ex.: LM Studio)"]
    end
    Banco["Site do seu banco"]

    Banco -- "você baixa o extrato" --> Voce
    Voce -- "arrasta o extrato e consulta o Painel" --> App
    App -- "pede para categorizar os gastos" --> IA
    IA -- "devolve as categorias" --> App
```

## E a inteligência artificial?

O projeto foi pensado para usar uma **IA que roda no seu próprio computador** (por exemplo, via
LM Studio ou Ollama). É o caminho padrão e recomendado: assim **nada** sai da sua máquina.

Mas **quem usa escolhe a IA.** Se preferir, basta apontar o app para qualquer servidor compatível
com a API da OpenAI — inclusive um serviço de IA em nuvem por assinatura com chave de API — ou usar
o sistema sem IA nenhuma (apenas com regras automáticas e classificação manual). Só lembre: ao
escolher uma IA na nuvem, as descrições das transações (ex.: `"MERCADO X"`) são enviadas a esse
serviço para classificação. Valores, saldos e números de conta nunca saem do computador.

---

## Sumário

- [O que o projeto entrega](#o-que-o-projeto-entrega)
- [Mercado e notícias](#mercado-e-notícias)
- [Contas compartilhadas](#contas-compartilhadas)
- [Como o projeto foi construído](#como-o-projeto-foi-construído)
- [Arquitetura](#arquitetura)
- [Arquitetura de pastas](#arquitetura-de-pastas)
- [Instalação](#instalação)
- [Como utilizar (IA local, IA em nuvem ou sem IA)](#como-utilizar-ia-local-ia-em-nuvem-ou-sem-ia)
- [Acesso pelo celular com Tailscale](#acesso-pelo-celular-com-tailscale)
- [Atualizando uma instalação](#atualizando-uma-instalação)
- [Configuração por variáveis de ambiente](#configuração-por-variáveis-de-ambiente)
- [Desenvolvimento, qualidade e testes](#desenvolvimento-qualidade-e-testes)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Licença](#licença)

---

## O que o projeto entrega

| Recurso | Descrição |
|---|---|
| **Importação idempotente** | Lê extratos **OFX** (1.x SGML e 2.x XML) e **CSV** (guiado por perfis `.toml` por banco). Evita duplicar ao reimportar o mesmo arquivo, sinaliza possíveis duplicatas entre formatos e permite desfazer uma importação. |
| **Classificação em camadas** | Aplica **regras determinísticas** primeiro; o que sobra entra numa **fila persistente no SQLite** processada em segundo plano pela IA em lotes, com validação contra as categorias ativas e corte de confiança (`< 60%` vai para revisão). |
| **Aprendizado por regras** | Ao corrigir a categoria de uma transação, o app deriva um padrão seguro (bloqueando termos genéricos como `PIX` ou `TED`), cria uma regra e reaplica às transações parecidas. |
| **Painel interativo** | Entradas, saídas líquidas, saldo, selo **"no vermelho"** e **Total investido**. Um calendário escolhe qualquer período, e clicar numa categoria ou num mês filtra cartões, gráficos, metas e destaques ao mesmo tempo. Meses parciais e **lacunas** (mês sem extrato) são explícitos, nunca viram zero. |
| **Metas por categoria** | Limite mensal por categoria, com quanto **resta** (ou quanto passou) no Painel. Todas as contas são feitas no servidor, em centavos inteiros. |
| **"O que mudou" (sem IA)** | Destaques por regras determinísticas: categorias acima ou abaixo da média, metas em atenção, gastos recorrentes e os maiores gastos do período. |
| **Transações e auditoria** | Lista paginada com filtros na URL (mês, categoria, estado, busca e duplicatas), correção rápida e gestão de categorias e regras. |
| **Contas compartilhadas** | Cada pessoa entra com usuário e senha e vê só as próprias finanças. Quem administra convida, muda papéis e desativa acessos. Detalhes em [Contas compartilhadas](#contas-compartilhadas). |
| **Mercado e notícias** | Indicadores oficiais, lista de ativos com comparativo em base 100 contra o CDI, manchetes e resumo do dia. Detalhes em [Mercado e notícias](#mercado-e-notícias). |
| **PWA instalável** | Interface responsiva (celular primeiro), instalável como aplicativo, com *service worker* que guarda **apenas o shell estático** (nunca respostas da API). |

---

## Mercado e notícias

A tela **Mercado** acompanha o cenário de investimentos sem misturar nada disso com os seus extratos:

- **Indicadores oficiais:** Selic meta, CDI, IPCA e dólar PTAX, com a data de referência de cada um.
- **Lista compartilhada e lista pessoal:** uma lista de ativos que todos veem (só quem administra
  edita) e a **Minha lista** de cada pessoa. Os códigos seguem o padrão do Yahoo Finance (ex.:
  `PETR4.SA`, `^BVSP`). Cada ativo mostra o último fechamento, a variação no dia e em 12 meses e
  um minigráfico.
- **Comparativo em base 100** (1 mês a 5 anos), com o CDI acumulado como referência.
- **Manchetes** dos feeds RSS/Atom cadastrados por quem administra.
- **Resumo do dia:** a IA escreve até 3 frases a partir de fatos montados pelo código, e todo
  número do texto é conferido contra esses fatos. Sem IA, vale um resumo determinístico.

Todas as contas são feitas no backend com inteiros e `Decimal`, nunca em `float`.

### Quando a coleta acontece

O *worker* coleta e guarda tudo no SQLite (a tela abre na hora e funciona sem internet): em dias
úteis às **09:00** e às **18:30** (horário de Brasília), ao iniciar se a última coleta tiver mais
de 12 horas, e sob demanda pelo botão **Atualizar agora**.

### O que sai do seu computador

Só o *worker* acessa a internet para o Mercado, com `GET` simples ao Banco Central
(`api.bcb.gov.br`), ao Yahoo Finance (`query1.finance.yahoo.com`) e aos feeds que você cadastrou.
Vão apenas códigos de séries, códigos de ativos e intervalos de datas — nunca transações, valores,
categorias, metas, usuários ou senhas. Um teste de integração intercepta uma coleta completa e
confere isso.

---

## Contas compartilhadas

Uma instalação serve várias pessoas, cada uma com as próprias finanças. Cada pessoa tem usuário e
senha próprios, e as contas ficam no banco SQLite do seu computador (nada de cadastro em serviço
externo).

### Papéis

| Papel | O que pode fazer |
|---|---|
| **Administra** | Tudo o que um membro faz e mais: convidar pessoas, revogar convites, mudar papéis, desativar ou reativar acessos, gerar códigos de redefinição de senha e editar a lista compartilhada e as fontes de notícias do Mercado. |
| **Membro** | Importar os próprios extratos, ver o próprio Painel, corrigir categorias, criar regras e metas, montar a própria lista de ativos e trocar a própria senha. |

Sempre existe pelo menos uma pessoa que administra: o app não deixa rebaixar nem desativar a
última.

### O que é de cada pessoa e o que é compartilhado

- **De cada pessoa (ninguém mais vê, nem quem administra):** transações, importações, contas
  bancárias, categorias, regras, metas e o Painel.
- **Compartilhado (todos veem):** indicadores, a lista compartilhada do Mercado, manchetes e o
  resumo do dia.
- O isolamento é aplicado no backend, em todas as consultas, e coberto por testes de API e por um
  teste ponta a ponta com duas pessoas.

### Primeiro acesso

Na primeira vez que o app abre (ou logo depois de atualizar uma instalação antiga), ele pede para
criar a conta de quem administra. Esse passo **só funciona no próprio computador**, em
`http://127.0.0.1:8000`: ninguém na rede consegue "tomar" a instalação antes de você. Os registros
que já existiam passam a ser dessa conta.

### Convidar alguém

1. Quem administra abre **Pessoas** (no menu da conta) e toca em **Gerar convite**.
2. O app mostra o link **uma vez só** (copie na hora). O convite vale por 24 horas e funciona uma
   vez.
3. A pessoa abre o link, escolhe o próprio usuário e senha e já entra.

### Esqueceu a senha?

- **Um membro:** quem administra toca em **Gerar código de redefinição** na linha da pessoa e
  entrega o link (vale por 30 minutos).
- **Quem administra (e não há outra pessoa que administre):** no próprio computador, gere o código
  pelo terminal e use-o na tela **Redefinir senha** (`http://127.0.0.1:8000/redefinir`):

  ```sh
  cd backend
  .venv/Scripts/python -m assistente.acesso redefinir-admin     # Linux/macOS: .venv/bin/python
  ```

### Sessão e senhas

- Senhas de 10 a 128 caracteres, guardadas só como hash **Argon2id**.
- A sessão fica num cookie `HttpOnly` e expira depois de **20 dias sem uso**.
- Em **Conta** você troca o nome e a senha, sai deste aparelho ou **sai de todos os aparelhos**
  (útil se perder o celular).
- Tentativas de login repetidas com senha errada são bloqueadas por um tempo.

---

## Como o projeto foi construído

As decisões de engenharia foram guiadas por quatro princípios: **simplicidade operacional**,
**exatidão financeira**, **desacoplamento real** e **privacidade verificável por testes**.

1. **Monólito modular hexagonal, sem infraestrutura pesada:** todo o estado e a fila assíncrona
   vivem em **SQLite (modo WAL, tabelas `STRICT`)**, operado por dois processos: `assistente.api`
   (HTTP) e `assistente.worker` (fila da IA e coleta de mercado). Se a IA estiver desligada ou
   lenta, o site continua rápido.
2. **A IA nunca faz contas nem inventa dados:** dinheiro trafega e é armazenado sempre em
   **centavos inteiros** (`Decimal` no Python; `bigint` no TypeScript). Datas de extrato são
   **datas civis** (`AAAA-MM-DD`), sem fuso horário. Respostas da IA passam por validação estrita;
   categorias inventadas nunca entram no banco.
3. **Fronteiras travadas por testes:** no backend, `test_arquitetura_camadas.py` garante que
   `dominio`, `portas` e `aplicacao` nunca importem adaptadores. No frontend, `fronteira.test.ts` e
   o Biome garantem que `src/nucleo/` é TypeScript puro e `src/estilo/` é CSS puro, de modo que só
   `src/ui/` depende do React.
4. **Qualidade, acessibilidade e privacidade no CI local:** hooks de `pre-commit` bloqueiam
   extratos reais, bancos e chaves; a suíte valida acessibilidade WCAG 2.1 AA com `axe-core`,
   orçamento de JS da 1ª visita (`≤ 180 KB gzip`), erros padronizados em **RFC 7807** e logs sem
   dados financeiros.

---

## Arquitetura

O repositório é um **monorepo com duas aplicações independentes**, `backend/` (Python 3.13,
FastAPI) e `frontend/` (React 18, Vite, TypeScript). Nenhuma importa código da outra: o contrato
entre elas é o OpenAPI de `/api/v1`, exportado pelo backend para `frontend/openapi.json` e
convertido em tipos TypeScript. Em uso real, a própria API serve o site compilado na mesma origem
(`http://127.0.0.1:8000`), sem CORS.

```mermaid
flowchart LR
    subgraph PC["Seu computador (127.0.0.1)"]
        direction LR
        NAV["Navegador / PWA (frontend/dist)"]
        TS["tailscale serve (HTTPS da tailnet)"]
        subgraph BE["backend/ (hexagonal)"]
            API["assistente.api (FastAPI: /api/v1 + site estatico)"]
            W["assistente.worker (fila de classificacao e coleta de mercado)"]
        end
        DB[("SQLite WAL (usuarios, transacoes, regras, fila, mercado)")]
    end
    IA["IA compativel OpenAI (local ou nuvem)"]
    MK["BCB, Yahoo Finance e feeds RSS"]
    CEL["Celular (opcional, na sua tailnet)"]

    NAV -- "HTTP /api/v1 (JSON)" --> API
    CEL -- "https://maquina.tailnet.ts.net" --> TS
    TS -- "proxy para 127.0.0.1:8000" --> API
    API --> DB
    W --> DB
    W -- "/v1/chat/completions" --> IA
    W -- "GET (so codigos de series e ativos)" --> MK
```

- **Backend (portas e adaptadores):** `dominio/` tem só regras financeiras puras; `aplicacao/`
  orquestra os casos de uso; `portas/` define as interfaces (`typing.Protocol`); `adaptadores/`
  implementa HTTP, SQLite, leitores OFX/CSV, IA, mercado e segurança. As dependências apontam
  sempre para dentro.
- **Frontend (camadas):** `src/nucleo/` (TypeScript puro: cliente da API, dinheiro, datas),
  `src/estilo/` (CSS puro) e `src/ui/` (React). O *service worker* em `pwa/` guarda só o shell
  estático. Mais detalhes em [`frontend/README.md`](frontend/README.md).

---

## Arquitetura de pastas

```text
assistente/
├── .github/assets/            # capturas de tela do README (dados fictícios)
├── .pre-commit-config.yaml    # CI local: segredos, ruff, pytest, contrato OpenAPI, tsc, biome, vitest
├── LICENSE                    # Licença MIT
├── backend/                   # API HTTP + worker (Python 3.13)
│   ├── exemplos/              # extratos e perfis CSV 100% fictícios
│   ├── scripts/               # OpenAPI, exemplos, calibragem do Argon2 e modelo do .bat de execução
│   ├── src/assistente/        # dominio/, portas/, aplicacao/, adaptadores/ e pontos de entrada
│   └── tests/                 # unitários, integração, fumaça com IA real e desempenho
├── frontend/                  # site/PWA (React 18 + Vite + TypeScript)
│   ├── pwa/                   # plugin de build e service worker do shell
│   ├── public/                # manifesto, ícones e script de tema inicial
│   ├── src/                   # nucleo/ (TS puro), estilo/ (CSS puro) e ui/ (React)
│   ├── tests/                 # Vitest + Testing Library + MSW + axe-core
│   ├── e2e/                   # testes ponta a ponta com Playwright
│   └── capturas/              # gera as capturas de tela do README
└── dados/                     # (NÃO versionada) seu banco real, perfis CSV dos seus bancos e extratos
```

---

## Instalação

### Pré-requisitos

- **Python 3.13+**
- **Node.js 22.12+**
- **Servidor de IA compatível com a API da OpenAI** *(opcional)*:
  - **Local (recomendado):** [LM Studio](https://lmstudio.ai/), Ollama ou `llama-server` (um modelo
    quantizado de ~8–9B parâmetros em `Q4_K_M`, como `Qwen 3.5 9B`, roda bem em GPUs de 8 GB VRAM).
  - **Em nuvem:** qualquer provedor que exponha `/v1/chat/completions` com chave `Bearer`.

### Passo a passo

```sh
# 1. Clonar o repositório
git clone <url-do-repositorio> assistente
cd assistente

# 2. Preparar o ambiente Python (backend/)
cd backend
python -m venv .venv
# No Windows:
.venv\Scripts\pip install -e ".[dev]"
# No Linux / macOS:
.venv/bin/pip install -e ".[dev]"

# 3. Instalar dependências e compilar o site/PWA (frontend/)
cd ../frontend
npm ci
npm run build          # gera o site estático + service worker em frontend/dist/
```

---

## Como utilizar (IA local, IA em nuvem ou sem IA)

### 1. Usando com IA Local (Padrão Recomendado — 100% Privado)

Neste modo, **nenhum dado seu sai do computador**. A única ida à internet é a coleta de mercado
do *worker*, que envia só códigos de séries e de ativos (veja
[Mercado e notícias](#mercado-e-notícias)).

#### Com o LM Studio (configuração padrão pronta para uso)
1. Abra o **LM Studio** (ou use a CLI `lms server start --port 1235` e `lms load qwen/qwen3.5-9b -c 2048 --parallel 1 --gpu max`) com o servidor local na porta `1235` (`http://127.0.0.1:1235/v1`).
2. Na raiz do projeto, suba o sistema:

#### No Windows (PowerShell)

```powershell
# Terminal 1 — Worker: classificação e coleta de mercado (em backend/)
cd backend
.\.venv\Scripts\python -m assistente.worker

# Terminal 2 — API + Site estático na mesma origem (em backend/)
cd backend
$env:ASSISTENTE_FRONTEND_DIR = "..\frontend\dist"
.\.venv\Scripts\python -m assistente.api
```

#### No Windows (Git Bash)

```bash
# Terminal 1 — Worker: classificação e coleta de mercado (em backend/)
cd backend
./.venv/Scripts/python -m assistente.worker

# Terminal 2 — API + Site estático na mesma origem (em backend/)
cd backend
export ASSISTENTE_FRONTEND_DIR="../frontend/dist"
./.venv/Scripts/python -m assistente.api
```

3. Abra **http://127.0.0.1:8000** no navegador (e clique em *Instalar aplicativo* na barra do
   navegador se quiser usá-lo como PWA). Na primeira vez, o app pede para criar a conta de quem
   administra (veja [Primeiro acesso](#primeiro-acesso)).

> **Usando outro servidor local (ex.: Ollama ou `llama.cpp`):** aponte `ASSISTENTE_IA_URL` (por
> exemplo `http://localhost:11434/v1`), `ASSISTENTE_IA_MODELO` (ex.: `qwen2.5:7b`) e defina
> `ASSISTENTE_IA_PREFILL=0` (o prefill `<think></think>` é uma otimização específica para desligar o
> raciocínio longo do Qwen 3.5 no LM Studio).

---

### 2. Usando com IA em Nuvem / por Assinatura (API compatível com OpenAI)

Se o seu computador não tiver GPU ou você preferir usar um modelo em nuvem (qualquer endpoint
compatível com `/v1/chat/completions`), configure as quatro variáveis da IA no ambiente antes de
subir a API e o *worker*:

#### No Windows (PowerShell)

```powershell
cd backend
$env:ASSISTENTE_FRONTEND_DIR = "..\frontend\dist"
$env:ASSISTENTE_IA_URL       = "https://api.openai.com/v1"     # ou outro provedor /v1
$env:ASSISTENTE_IA_MODELO    = "gpt-4o-mini"                   # modelo escolhido no provedor
$env:ASSISTENTE_IA_CHAVE     = "sk-sua-chave-aqui"             # enviada como Authorization: Bearer
$env:ASSISTENTE_IA_PREFILL   = "0"                             # obrigatório na maioria das APIs em nuvem

# Em outro terminal (com as mesmas variáveis ASSISTENTE_IA_* definidas):
# .\.venv\Scripts\python -m assistente.worker
.\.venv\Scripts\python -m assistente.api
```

#### No Windows (Git Bash)

```bash
cd backend
export ASSISTENTE_FRONTEND_DIR="../frontend/dist"
export ASSISTENTE_IA_URL="https://api.openai.com/v1"
export ASSISTENTE_IA_MODELO="gpt-4o-mini"
export ASSISTENTE_IA_CHAVE="sk-sua-chave-aqui"
export ASSISTENTE_IA_PREFILL="0"

# Em outro terminal Git Bash (com as mesmas variáveis ASSISTENTE_IA_* definidas):
# ./.venv/Scripts/python -m assistente.worker
./.venv/Scripts/python -m assistente.api
```

#### No Linux / macOS (Bash/Zsh)

```sh
cd backend
export ASSISTENTE_FRONTEND_DIR="../frontend/dist"
export ASSISTENTE_IA_URL="https://api.openai.com/v1"
export ASSISTENTE_IA_MODELO="gpt-4o-mini"
export ASSISTENTE_IA_CHAVE="sk-sua-chave-aqui"
export ASSISTENTE_IA_PREFILL="0"

.venv/bin/python -m assistente.worker &
.venv/bin/python -m assistente.api
```

> **Compromisso de privacidade com IA em nuvem:**
> - O banco de dados SQLite, os valores em dinheiro, os saldos e os números de conta **continuam
>   100% locais** e nunca são enviados.
> - Para classificar as transações que não bateram em nenhuma regra sua, o *worker* envia ao
>   provedor escolhido **apenas o sinal (`DEBITO`/`CREDITO`), a descrição do lançamento e a lista de
>   nomes das suas categorias ativas**.
> - O **resumo do dia** da tela Mercado envia ao provedor só fatos públicos de mercado
>   (indicadores, variações dos ativos da lista e títulos de manchetes).
> - **Nunca grave sua chave em arquivos versionados pelo Git.**

---

### 3. Usando sem IA (100% determinístico)

Não quer ligar nenhuma IA agora? Basta iniciar apenas a API (`python -m assistente.api`). Você
importa os extratos normalmente, as suas regras classificam o que já conhecem na hora, você corrige
manualmente o que quiser (criando novas regras) e, se um dia ligar o *worker* com uma IA, a fila
processa o restante sem perder nada.

---

### 4. Uso diário com os seus extratos reais (pasta privada `dados/`)

Por padrão, os comandos acima usam o banco de demonstração `backend/exemplos/dev.db` (dados
fictícios), evitando misturar testes com a sua vida financeira. Para usar para valer no Windows:

1. Copie `backend/scripts/modelo_execucao_real.bat.txt` para a **raiz** do repositório e renomeie
   para `rodar_real.bat` (arquivos `.bat` na raiz e a pasta `dados/` não vão para o Git).
2. Se for usar IA em nuvem, descomente e preencha as linhas `ASSISTENTE_IA_*` dentro do seu
   `rodar_real.bat` local.
3. Para bancos que exportam CSV, crie o perfil `.toml` do seu banco dentro de `dados/perfis_csv/`
   seguindo `backend/exemplos/perfis_csv/exemplo.toml`.
4. Dê dois cliques em `rodar_real.bat`: ele aponta o SQLite para `dados/real/assistente.db`, serve
   `frontend/dist` e sobe API + *worker* em **http://127.0.0.1:8000**.

---

### 5. Modo de desenvolvimento (com recarregamento ao vivo)

Para alterar código com dados fictícios em três terminais:

```sh
# 1. API em http://127.0.0.1:8000 (usa backend/exemplos/dev.db)
cd backend && .venv/Scripts/python -m assistente.api

# 2. Worker (fila de classificação e coleta de mercado)
cd backend && .venv/Scripts/python -m assistente.worker

# 3. Vite em http://127.0.0.1:5173 (proxy /api -> 127.0.0.1:8000)
cd frontend && npm run dev
```

> Acesse sempre por `127.0.0.1` (não por IP da rede local): a API recusa cabeçalhos `Host`/`Origin`
> não autorizados. Para usar no celular, veja
> [Acesso pelo celular com Tailscale](#acesso-pelo-celular-com-tailscale).

---

## Acesso pelo celular com Tailscale

O app continua escutando **só em `127.0.0.1`**. O [Tailscale](https://tailscale.com/) cria uma rede
privada entre os seus aparelhos (a *tailnet*) e publica o app com HTTPS **só dentro dela**, sem
abrir portas no roteador.

> **Nunca use `tailscale funnel`** com este app: o *funnel* publica o endereço na internet aberta.

1. Instale o Tailscale no PC e no celular e entre com a **mesma conta** nos dois.
2. No console do Tailscale, na página **DNS**, ative o **MagicDNS** e os **HTTPS Certificates**.
3. Crie a conta de quem administra no próprio PC (`http://127.0.0.1:8000`), se ainda não criou.
4. No PC, publique o app na tailnet (a configuração continua valendo depois de reiniciar):

   ```sh
   tailscale serve --bg 8000
   ```

   A saída mostra o endereço, no formato `https://<maquina>.<tailnet>.ts.net/`.
5. Autorize esse endereço: no `rodar_real.bat`, descomente a linha `ASSISTENTE_HOSTS_EXTRAS` e
   troque pelo seu endereço (sem `https://`), depois reinicie a API.
6. No celular, com o Tailscale ligado, abra `https://<maquina>.<tailnet>.ts.net`, entre e instale o
   PWA.

- **No Chrome, desligue o "DNS seguro"** (Configurações → Privacidade e segurança → Usar DNS
  seguro): com ele ligado, o navegador não resolve o endereço `.ts.net`.
- Para outra pessoa usar pelo celular dela, compartilhe a máquina pelo console do Tailscale
  (**Share**); ela entra no app com o próprio usuário.

---

## Atualizando uma instalação

**Pare a API e o *worker* antes de atualizar** (feche as duas janelas ou use `Ctrl+C`). Na
primeira abertura depois da atualização, o banco é migrado; dois processos subindo juntos durante
uma migração podem disputar o arquivo.

```sh
git pull
cd backend  && .venv/Scripts/pip install -e ".[dev]"     # Linux/macOS: .venv/bin/pip
cd ../frontend && npm ci && npm run build
```

Depois, suba a API e o *worker* de novo.

- **Cópia de segurança automática:** migrações que reorganizam o banco (como a `0007`, das contas
  compartilhadas) gravam antes uma cópia ao lado dele, `<banco>.antes-0007.bak`. A cópia nunca vai
  para o Git.
- **Para voltar atrás:** pare a API e o *worker*, guarde o banco atual em outro lugar, renomeie a
  cópia `.bak` para o nome do banco (apague os arquivos `-wal` e `-shm` ao lado, se existirem) e
  use a versão anterior do app.
- **Vindo de uma versão sem contas:** depois da `0007`, abra `http://127.0.0.1:8000` no próprio PC
  e crie a conta de quem administra. Todos os registros que já existiam ficam nessa conta.

---

## Configuração por variáveis de ambiente

Nenhum caminho absoluto é fixo no código; toda a configuração vem do ambiente. As principais:

| Variável | Padrão | Descrição |
|---|---|---|
| `ASSISTENTE_DB_PATH` | `exemplos/dev.db` | Caminho do arquivo SQLite. |
| `ASSISTENTE_PERFIS_DIR` | `exemplos/perfis_csv` | Pasta com os perfis `.toml` de leitura de CSV. |
| `ASSISTENTE_FRONTEND_DIR` | *(vazio)* | Pasta do site compilado (`frontend/dist`); vazio expõe apenas a API. |
| `ASSISTENTE_IA_URL` | `http://127.0.0.1:1235/v1` | Endpoint base compatível com OpenAI. |
| `ASSISTENTE_IA_MODELO` | `qwen/qwen3.5-9b` | Modelo no servidor local ou no provedor em nuvem. |
| `ASSISTENTE_IA_CHAVE` | *(vazio)* | Chave `Bearer` opcional para IA em nuvem (nunca registrada em logs). |
| `ASSISTENTE_IA_PREFILL` | `1` | `1` envia prefill `<think></think>` (Qwen 3.5 local); use `0` em APIs na nuvem ou outros modelos. |
| `ASSISTENTE_HOST` | `127.0.0.1` | Interface de rede da API. Mantenha `127.0.0.1`; para o celular, use o Tailscale. |
| `ASSISTENTE_HOSTS_EXTRAS` | *(vazio)* | Nomes extras aceitos no `Host`/`Origin`, separados por vírgula (ex.: `<maquina>.<tailnet>.ts.net`). |
| `ASSISTENTE_PORTA` | `8000` | Porta TCP da API (e do site em produção). |

Ajustes finos (tempo e tamanho dos lotes da IA, segredo HMAC, custo do Argon2id) estão em
`backend/src/assistente/config.py`.

---

## Desenvolvimento, qualidade e testes

```sh
# Backend (dentro de backend/)
.venv/Scripts/python -m pytest                        # suíte unitária e de integração
.venv/Scripts/python -m pytest -m lento               # testes de desempenho (10k transações)
.venv/Scripts/python -m pytest -m ia_local            # fumaça com a IA local real ligada
.venv/Scripts/python -m pip_audit --skip-editable      # vulnerabilidades conhecidas nas dependências Python
.venv/Scripts/python scripts/exportar_openapi.py --verificar

# Frontend (dentro de frontend/)
npm run check             # sincronia OpenAPI + TypeScript (app e núcleo) + Biome
npm test                  # Vitest (núcleo, componentes, telas, MSW e axe-core)
npm run build             # build de produção + auditoria de URLs + orçamento <= 180 KB gzip
npx playwright test       # testes ponta a ponta (E2E) no navegador
npx playwright test -c playwright.capturas.config.ts   # regenera as capturas de .github/assets/ (após o build)

# Raiz do monorepo (CI local completo)
backend/.venv/Scripts/pre-commit run --all-files
```

A suíte tem mais de 1.600 testes no backend, mais de 850 no frontend e cenários ponta a ponta com
Playwright (com axe nos três temas). Nenhum deles acessa a internet: a coleta de mercado dos testes
usa uma rede simulada, e as contas e extratos são fictícios.

**Atualizando o contrato entre Backend e Frontend:** sempre que alterar rotas ou DTOs em
`backend/src/assistente/adaptadores/api/`, execute:

```sh
cd backend  && .venv/Scripts/python scripts/exportar_openapi.py
cd frontend && npm run gerar:api
```

---

## Privacidade e segurança

- **Nunca sai do PC:** o banco SQLite, os extratos, transações, valores, saldos, categorias, metas,
  usuários e senhas. Números completos de conta nem são gravados (só os 4 últimos dígitos).
- **IA local por padrão:** com a IA local, nada é enviado para fora. Com IA em nuvem, vão só as
  descrições dos lançamentos a classificar e os fatos públicos do resumo do dia.
- **Login com Argon2id:** toda rota da API exige sessão; senhas guardadas só como hash Argon2id e
  sessão em cookie `HttpOnly`.
- **Acesso só pela tailnet:** a API escuta apenas em `127.0.0.1` e aceita só os nomes autorizados;
  o celular entra pelo `tailscale serve`, nunca pela internet aberta.
- **CSP estrita:** o site é entregue com `Content-Security-Policy` restritiva, fontes locais e
  nenhuma chamada a CDNs; o *service worker* nunca guarda respostas da API.
- **Trava contra commits acidentais:** `.gitignore` e um hook de `pre-commit` bloqueiam `dados/`,
  bancos, extratos, `.env` e chaves.

---

## Licença

Distribuído sob a **Licença MIT**: você pode usar, copiar, modificar e redistribuir o código,
inclusive para fins comerciais, desde que mantenha o aviso de copyright e a licença. O software é
fornecido "como está", sem garantias. Veja o texto completo em [`LICENSE`](LICENSE).
