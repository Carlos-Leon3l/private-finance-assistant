# Assistente Financeiro Local

**Um jeito simples de entender para onde vai o seu dinheiro, sem entregar a sua vida financeira
para ninguém.**

## Por que este projeto existe

Quase todo mundo já terminou o mês sem saber direito o que aconteceu com o dinheiro. Os aplicativos
que resolvem isso costumam pedir acesso à conta do banco, guardar o extrato na nuvem de uma empresa
ou cobrar assinatura. Já a planilha feita à mão dá trabalho e acaba abandonada.

Este projeto nasceu de uma pergunta: **dá para ter um assistente financeiro inteligente que roda só
no meu computador?** A resposta virou este app.

## O objetivo

- **Saber, em segundos, como está o mês:** quanto entrou, quanto saiu, em que você mais gastou e se
  está **no vermelho** (gastando mais do que ganha).
- **Ver a evolução ao longo do tempo:** comparar meses, inclusive com extratos antigos, e perceber
  hábitos antes que virem problema.
- **Dar o mínimo de trabalho:** você só baixa o extrato no site do banco e arrasta para o app. Uma
  inteligência artificial que roda **no seu próprio computador** separa os gastos em categorias
  (mercado, transporte, contas, lazer…) e aprende com as suas correções.
- **Garantir privacidade total:** nenhum extrato, saldo ou senha vai para a internet. Não há
  cadastro, servidor de terceiros nem anúncio.

## Para quem é

Para qualquer pessoa ou família que queira organizar as finanças sem planilha e sem entregar os
próprios dados. Também para quem gosta de ter as próprias ferramentas. Funciona no navegador do PC
e do celular e pode ser instalado como app (PWA).

## Como é usar no dia a dia

1. Baixe o extrato do mês no site do seu banco (arquivo OFX ou CSV).
2. Abra o app e arraste o arquivo para a tela **Importar**.
3. O app classifica sozinho o que já conhece pelas suas regras. O resto, a IA local separa em
   categorias em segundo plano.
4. Abra o **Painel**: totais do mês, gastos por categoria, alerta de "no vermelho" e a evolução dos
   últimos meses.
5. Algo ficou na categoria errada? Corrija uma vez e deixe marcado "criar regra": nas próximas
   vezes o app acerta sozinho.

## Para onde vai

Hoje o foco é organizar o dinheiro. As próximas fases transformam o app num **assistente**:
- um resumo pela manhã no celular;
- notícias de investimentos filtradas;
- perguntas em linguagem natural ("quanto gastei com delivery este ano?");
- comparação de preços;
- dicas como "cuidado, neste ritmo o mês fecha no vermelho".

Veja o [Roadmap](#roadmap).

---

## Em termos técnicos

Gestão financeira pessoal **local-first**: importa extratos bancários (OFX/CSV), classifica as
transações com regras e com uma **IA que roda no seu computador**, calcula as métricas do mês e
mostra tudo num site/PWA feito para o celular.

> **Nenhum dado financeiro sai do computador.** A API escuta só em `127.0.0.1`, o banco é um
> arquivo SQLite local e a IA é um modelo rodando na sua máquina (ex.: LM Studio).

- [O que faz](#o-que-faz)
- [Status](#status)
- [Arquitetura](#arquitetura)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Instalação](#instalação)
- [Configuração](#configuração)
- [Desenvolvimento e testes](#desenvolvimento-e-testes)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Roadmap](#roadmap)

---

## O que faz

| Recurso | Descrição |
|---|---|
| **Importar extratos** | OFX e CSV (o formato de cada banco é descrito num *perfil* `.toml`). Detecta arquivo já importado, transações repetidas e possíveis duplicatas entre formatos. Importação pode ser desfeita. |
| **Classificar** | Primeiro por **regras** (ex.: "MERCADO X" → Mercado); o que sobra vai para uma **fila** processada pela IA local, com nível de confiança. Classificações incertas ficam "para revisar". |
| **Corrigir e aprender** | Ao corrigir a categoria de uma transação, o app pode criar uma regra e reaplicá-la às transações parecidas. |
| **Métricas do mês** | Entradas, saídas, saldo do mês, gastos por categoria e o alerta **"no vermelho"** (saídas maiores que entradas). |
| **Histórico** | Evolução mês a mês, inclusive com extratos antigos e meses parciais. Meses sem extrato aparecem como **lacuna**, nunca como zero. |
| **Site / PWA** | Feito primeiro para o celular, com 3 temas (claro, escuro grafite e **bege** para conforto visual), acessível (WCAG AA) e instalável. |

## Status

Em desenvolvimento ativo, na **fase 1** (finanças).

| Parte | Situação |
|---|---|
| Backend: importação, regras, fila, IA local, métricas, API | ✅ pronto (700+ testes) |
| Frontend: base, temas, componentes, animações, contrato da API | ✅ pronto |
| Frontend: telas Painel, Transações, Importar, Categorias | 🔄 em construção |
| PWA instalável e testes ponta a ponta | ⏳ próximo |

## Arquitetura

Um **monorepo** com duas aplicações independentes, que só conversam por **HTTP + contrato OpenAPI**:

- **`backend/`** — Python 3.13 + FastAPI + SQLite, organizado como **monólito modular hexagonal**
  (*ports & adapters*). Dois processos: a **API** e o **worker** da fila de classificação.
- **`frontend/`** — React 18 + Vite + TypeScript, organizado em camadas para que **o framework de UI
  possa ser trocado** sem reescrever a lógica.

Em produção a própria API serve o site já compilado (mesma origem, sem CORS).

### Visão geral

```mermaid
flowchart LR
    subgraph PC["Seu computador (127.0.0.1)"]
        direction LR
        U["Navegador / PWA<br/>(celular ou PC)"]
        subgraph BE["backend/"]
            API["API FastAPI<br/>/api/v1 + site estático"]
            W["Worker<br/>fila de classificação"]
        end
        DB[("SQLite<br/>transações, regras,<br/>categorias, fila")]
        IA["IA local<br/>LM Studio (API compatível OpenAI)"]
    end
    U -- "HTTP /api/v1 (JSON)" --> API
    API --> DB
    W --> DB
    W -- "/v1/chat/completions" --> IA
    API -. "GET /saude: IA online?" .-> IA
```

### Backend: camadas hexagonais

As dependências apontam **sempre para dentro**: o domínio não conhece banco, HTTP nem IA.
Um teste automático (`tests/unit/test_arquitetura_camadas.py`) impede que `dominio`, `portas` ou
`aplicacao` importem adaptadores.

```mermaid
flowchart TB
    subgraph AD["adaptadores/ (detalhes trocáveis)"]
        HTTP["api/<br/>FastAPI, DTOs, erros RFC 7807"]
        SQL["sqlite/<br/>repositórios, fila"]
        LEI["leitores/<br/>OFX, CSV + perfis"]
        IAA["ia/<br/>LM Studio, IA falsa (testes)"]
    end
    subgraph APP["aplicacao/ (casos de uso)"]
        UC["importar_extrato · classificar · corrigir_categoria<br/>resumo · meses · categorias"]
    end
    subgraph PO["portas/ (interfaces)"]
        P["Repositorio* · Fila · LeitorExtrato · ClassificadorIA"]
    end
    subgraph DO["dominio/ (regras puras)"]
        D["Transacao · Categoria · Regra · Dinheiro<br/>métricas · normalização"]
    end
    HTTP --> UC
    UC --> P
    UC --> D
    P --> D
    SQL -. implementa .-> P
    LEI -. implementa .-> P
    IAA -. implementa .-> P
```

### Modelo de domínio (UML)

```mermaid
classDiagram
    direction LR
    class Conta {
        +int id
        +str banco
        +str numero_mascarado
        +str apelido
    }
    class Importacao {
        +int id
        +str formato
        +str hash_arquivo
        +ContadoresImportacao contadores
        +datetime criada_em
    }
    class Transacao {
        +int id
        +date data
        +str descricao
        +int valor_centavos
        +Origem origem
        +Estado estado
        +bool possivel_duplicata
        +sinal() Sinal
    }
    class Categoria {
        +int id
        +str nome
        +TipoCategoria tipo
        +bool padrao
        +bool ativa
        +bool protegida
    }
    class Regra {
        +int id
        +str padrao
        +Sinal sinal
        +bool ativa
    }
    class Estado {
        <<enumeration>>
        sem_categoria
        na_fila
        classificada
        pendente_revisao
    }
    class Origem {
        <<enumeration>>
        regra
        ia
        usuario
    }
    class TipoCategoria {
        <<enumeration>>
        saida
        entrada
        neutra
    }
    Conta "1" --> "*" Importacao : recebe
    Conta "1" --> "*" Transacao : possui
    Importacao "1" --> "*" Transacao : trouxe
    Transacao "*" --> "0..1" Categoria : classificada em
    Regra "*" --> "1" Categoria : aplica
    Transacao ..> Estado
    Transacao ..> Origem
    Categoria ..> TipoCategoria
```

Valores em dinheiro são sempre **inteiros em centavos** (negativo = saída), nunca `float`.

### Fluxo de uma importação (sequência)

```mermaid
sequenceDiagram
    autonumber
    actor V as Você
    participant S as Site (PWA)
    participant A as API
    participant B as SQLite
    participant W as Worker
    participant I as IA local

    V->>S: escolhe o extrato (.ofx / .csv)
    S->>A: POST /api/v1/importacoes
    A->>A: lê o arquivo (leitor OFX/CSV) e normaliza
    A->>B: grava transações novas (ignora repetidas)
    A->>A: aplica regras conhecidas
    A->>B: enfileira o que ficou sem categoria
    A-->>S: resumo (novas, duplicadas, por regra, na fila)
    loop a cada 3 s, só enquanto houver pendentes
        S->>A: GET /tarefas e /saude
    end
    W->>B: pega a próxima tarefa da fila
    W->>I: pede a categoria (lote, só descrição e sinal)
    I-->>W: categoria + confiança
    W->>B: grava (confiança baixa → "para revisar")
    S->>A: GET /resumo e /meses (painel atualizado)
```

### Frontend: camadas trocáveis

```mermaid
flowchart LR
    UI["ui/<br/>React: telas, componentes,<br/>gráficos, hooks"]
    EST["estilo/<br/>CSS puro: tokens,<br/>3 temas, movimento"]
    NUC["nucleo/<br/>TypeScript puro: cliente da API,<br/>tipos gerados do OpenAPI,<br/>dinheiro, datas, regras de cache"]
    API[("API /api/v1")]
    UI --> NUC
    UI --> EST
    NUC --> API
```

- **`nucleo/`** não importa React, Vite nem `window` (verificado por teste em lista branca). Trocar
  de framework = reescrever só `ui/`.
- **`estilo/`** é CSS puro com variáveis, reutilizável por qualquer framework.
- Os tipos da API são **gerados** de `frontend/openapi.json`, que o backend exporta; o `check` falha se
  frontend e backend divergirem.

## Estrutura de pastas

```text
.
├── backend/                       # Python 3.13 (API + worker)
│   ├── pyproject.toml
│   ├── src/assistente/
│   │   ├── dominio/               # entidades e regras puras (dinheiro, métricas, normalização)
│   │   ├── portas/                # interfaces: repositórios, fila, leitor de extrato, IA
│   │   ├── aplicacao/             # casos de uso: importar, classificar, corrigir, resumo, meses
│   │   ├── adaptadores/
│   │   │   ├── api/               # FastAPI: rotas, DTOs, erros RFC 7807, site estático + CSP
│   │   │   ├── sqlite/            # repositórios e fila em SQLite
│   │   │   ├── leitores/          # OFX, CSV e perfis de banco (.toml)
│   │   │   └── ia/                # cliente LM Studio (compatível OpenAI) e IA falsa
│   │   ├── config.py              # configuração só por variáveis de ambiente
│   │   ├── api.py                 # python -m assistente.api
│   │   └── worker.py              # python -m assistente.worker
│   ├── exemplos/                  # extratos e perfis FICTÍCIOS para desenvolvimento
│   ├── scripts/                   # exportar OpenAPI, gerar exemplos, verificações do pre-commit
│   └── tests/                     # unit/, integracao/, lento/ (desempenho), fumaca/ (IA real)
├── frontend/                      # React 18 + Vite + TypeScript strict
│   ├── openapi.json               # contrato exportado pelo backend
│   ├── public/                    # arquivos estáticos (tema aplicado antes da 1ª pintura)
│   ├── src/
│   │   ├── nucleo/                # TS puro: api/, dominio/, estado/, tema, preferências
│   │   ├── estilo/                # CSS puro: tokens, temas, fontes, movimento
│   │   └── ui/                    # React: app/ (casca, rotas), componentes/, graficos/, hooks/, telas/
│   └── tests/                     # Vitest + Testing Library + MSW + axe
├── .pre-commit-config.yaml        # CI local: segredos, ruff, pytest, tsc, biome, vitest
└── dados/                         # (NÃO versionada) seu banco e perfis reais
```

## Instalação

### Requisitos

- **Python 3.13+**
- **Node.js 22.12+**
- **[LM Studio](https://lmstudio.ai/)** (opcional, para a classificação por IA) com um modelo de
  ~8–9B quantizado (ex.: Qwen 3.5 9B Q4_K_M) e o servidor local ligado. Sem IA, as regras continuam
  funcionando e a fila espera a IA ficar disponível.

### 1. Clonar

```sh
git clone <url-do-repositorio> assistente
cd assistente
```

### 2. Backend

```sh
cd backend
python -m venv .venv
# Windows
.venv\Scripts\pip install -e ".[dev]"
# Linux / macOS
.venv/bin/pip install -e ".[dev]"
```

### 3. Frontend

```sh
cd frontend
npm ci
npm run build          # gera frontend/dist
```

### 4. Rodar (modo de desenvolvimento, com dados fictícios)

Em três terminais:

```sh
# API em http://127.0.0.1:8000  (usa backend/exemplos/dev.db)
cd backend && .venv/Scripts/python -m assistente.api

# Worker da fila (precisa do LM Studio ligado para classificar)
cd backend && .venv/Scripts/python -m assistente.worker

# Site com recarregamento automático em http://127.0.0.1:5173
cd frontend && npm run dev
```

> Use `127.0.0.1`, não outro IP: a API recusa origens diferentes.

### 5. Usar com os seus extratos

O arquivo `backend/scripts/modelo_execucao_real.bat.txt` é um modelo para Windows: copie-o para a raiz
do repositório, renomeie para `.bat` e execute. Ele aponta o banco e os perfis para a pasta privada
`dados/` (ignorada pelo Git), serve o site de `frontend/dist` e abre a API e o worker.
Depois é só acessar **http://127.0.0.1:8000**.

Para um banco que exporta CSV, crie um perfil `.toml` em `dados/perfis_csv/` seguindo
`backend/exemplos/perfis_csv/exemplo.toml`.

## Configuração

Tudo por variáveis de ambiente (nenhum caminho fixo no código):

| Variável | Padrão | Para quê |
|---|---|---|
| `ASSISTENTE_DB_PATH` | `exemplos/dev.db` | arquivo SQLite |
| `ASSISTENTE_PERFIS_DIR` | `exemplos/perfis_csv` | perfis de CSV dos bancos |
| `ASSISTENTE_FRONTEND_DIR` | *(vazio)* | pasta do site compilado; vazio = API sem site |
| `ASSISTENTE_IA_URL` | `http://localhost:1235/v1` | servidor de IA compatível com a API da OpenAI |
| `ASSISTENTE_IA_MODELO` | `qwen/qwen3.5-9b` | modelo a usar |
| `ASSISTENTE_HOST` | `127.0.0.1` | interface da API (mantenha local) |
| `ASSISTENTE_PORTA` | `8000` | porta da API |
| `ASSISTENTE_SEGREDO` | *(opcional)* | segredo local; sem ele, um é gerado ao lado do banco |

**Sobre a IA:** a classificação passa pela porta `ClassificadorIA`. O adaptador atual conversa com
qualquer servidor local no formato `/v1/chat/completions` (LM Studio, llama.cpp server, Ollama no modo
OpenAI). Suporte a provedores na nuvem com chave de API é uma evolução prevista — se usar um, lembre
que as descrições das transações sairão do seu computador.

## Desenvolvimento e testes

```sh
# Backend (em backend/)
.venv/Scripts/python -m pytest                 # testes rápidos
.venv/Scripts/python -m pytest -m lento        # desempenho
.venv/Scripts/python -m pytest -m ia_local     # fumaça com o LM Studio real

# Frontend (em frontend/)
npm run check      # contrato da API + TypeScript + Biome
npm test           # Vitest (núcleo, componentes, telas, acessibilidade com axe)
npm run build      # build de produção (falha se o JS inicial passar de 180 KB gzip)
```

**Contrato da API:** ao mudar uma rota, rode `scripts/exportar_openapi.py` no backend e
`npm run gerar:api` no frontend, e versione os dois arquivos gerados.

**pre-commit** (na raiz): `pip install pre-commit && pre-commit install`. Ele bloqueia extratos e
segredos, roda ruff + pytest quando o backend muda e check + Vitest quando o frontend muda.

## Privacidade e segurança

- API só em `127.0.0.1`, com allowlist de `Host`/`Origin`, CSP restritiva
  (`default-src 'self'`) e erros no padrão RFC 7807 sem detalhes internos.
- Nenhum número de conta completo e nenhum nome de arquivo é guardado. Logs só têm ids, contagens e
  tempos.
- O navegador não guarda nada financeiro: só o tema e o estado do menu. O site não chama nenhum
  servidor de terceiros, e as fontes são locais.
- O repositório tem **apenas dados fictícios** (`backend/exemplos/`); um hook do pre-commit bloqueia
  extratos reais e chaves.

## Roadmap

1. **Finanças (fase atual)**: extratos, classificação, métricas, site/PWA.
2. **Mercado**: notícias de investimentos e negócios filtradas.
3. **Mensagens**: resumo diário pela manhã (ex.: WhatsApp).
4. **Assistente**: perguntas em linguagem natural sobre os próprios gastos.
5. **Preços**: busca e comparação de produtos.
6. **Família**: PWA multiusuário, servidor 24h em casa e dicas proativas
   ("cuidado para não fechar no vermelho").

## Licença

A definir.
