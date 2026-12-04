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
  computador. Não há cadastro, telemetria, servidor obrigatório de terceiros nem anúncios.

## Como fica

O **Painel interativo** responde em um olhar: clique numa categoria ou num mês e todo o resto se
ajusta. Todas as imagens abaixo usam extratos 100% fictícios.

<p align="center">
  <img src=".github/assets/painel-desktop-claro.png" alt="Painel no computador, tema claro: cartões de entradas, saídas, saldo e total investido, evolução mensal e metas por categoria" width="100%">
</p>

<p align="center">
  <img src=".github/assets/painel-desktop-escuro-filtro.png" alt="Painel no computador, tema escuro, com filtro cruzado por categoria e mês: os cartões, o gráfico e as metas acompanham a seleção" width="100%">
</p>

<table>
  <tr>
    <td width="30%" align="center">
      <img src=".github/assets/painel-celular-bege.png" alt="Painel no celular (390 px de largura), tema bege" width="100%">
    </td>
    <td width="70%" align="center">
      <img src=".github/assets/categorias-metas.png" alt="Tela de categorias, com a meta mensal de gasto de cada categoria" width="100%">
    </td>
  </tr>
</table>

---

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
- [Como o projeto foi construído](#como-o-projeto-foi-construído)
- [Diagrama de casos de uso](#diagrama-de-casos-de-uso)
- [Arquitetura e separação entre Frontend e Backend](#arquitetura-e-separação-entre-frontend-e-backend)
- [Arquitetura de pastas (versão final)](#arquitetura-de-pastas-versão-final)
- [Instalação](#instalação)
- [Como utilizar (IA local, IA em nuvem ou sem IA)](#como-utilizar-ia-local-ia-em-nuvem-ou-sem-ia)
- [Configuração por variáveis de ambiente](#configuração-por-variáveis-de-ambiente)
- [Desenvolvimento, qualidade e testes](#desenvolvimento-qualidade-e-testes)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Roadmap](#roadmap)
- [Licença](#licença)

---

## O que o projeto entrega

| Recurso | Descrição |
|---|---|
| **Importação idempotente** | Lê extratos **OFX** (1.x SGML e 2.x XML) e **CSV** (guiado por perfis `.toml` por banco). Evita duplicar ao reimportar o mesmo arquivo, sinaliza possíveis duplicatas entre formatos e permite desfazer uma importação com segurança. |
| **Classificação em camadas** | Aplica **regras determinísticas** primeiro; o que sobra entra numa **fila persistente no SQLite** processada em segundo plano pela IA em lotes, com validação contra a lista de categorias ativas e corte de confiança (`< 60%` vai para revisão). |
| **Aprendizado por regras** | Ao corrigir a categoria de uma transação, o app deriva um padrão seguro (bloqueando termos genéricos como `PIX` ou `TED`), cria uma regra e reaplica automaticamente às transações parecidas. |
| **Painel interativo com filtro cruzado** | Mostra entradas, saídas líquidas (estornos abatem gastos), saldo, selo **"no vermelho"** e o **Total investido** (aplicado e resgatado; investimentos e transferências ficam como movimentações neutras). Um **calendário** escolhe qualquer período (com atalhos como "Este ano"), e clicar numa categoria ou num mês filtra cartões, gráficos, metas e destaques ao mesmo tempo, com a seleção salva na URL. Meses parciais e **lacunas** (mês sem extrato) são explícitos, nunca viram zero. |
| **Metas por categoria** | Defina um limite mensal por categoria e acompanhe no Painel quanto **resta** (ou quanto passou), com limite proporcional quando o período não é um mês inteiro. Todas as contas são feitas no servidor, em centavos inteiros. |
| **"O que mudou" (sem IA)** | Destaques calculados por regras determinísticas: categorias acima ou abaixo da média dos períodos anteriores, metas em atenção ou estouradas, gastos recorrentes (com o total mensal) e os maiores gastos do período. |
| **Primeiros passos** | Cartão de boas-vindas no Painel que marca sozinho o que já foi feito (importar o extrato, revisar o que está sem categoria, criar a primeira meta), some quando tudo termina e pode ser dispensado. |
| **Transações e auditoria** | Lista paginada com filtros sincronizados na URL (mês, categoria, estado, busca textual e possíveis duplicatas), correção rápida e gestão completa de categorias e regras. |
| **PWA instalável** | Interface responsiva (celular primeiro, barra inferior no mobile e menu lateral retrátil no desktop), instalável como aplicativo, com *service worker* próprio que guarda **apenas o shell estático** (nunca respostas da API). |

---

## Como o projeto foi construído

As decisões de engenharia foram guiadas por quatro princípios: **simplicidade operacional**,
**exatidão financeira**, **desacoplamento real** e **privacidade verificável por testes**.

1. **Monólito modular hexagonal sem infraestrutura pesada:**
   Em vez de microsserviços, Redis ou brokers externos para rodar num único PC, todo o estado e a
   fila assíncrona vivem em **SQLite (modo WAL, tabelas `STRICT`)**, operado por dois processos
   independentes: `assistente.api` (HTTP) e `assistente.worker` (fila da IA). Se a IA estiver
   desligada ou lenta, o site continua rápido e responsivo.
2. **A IA nunca faz contas nem inventa dados:**
   Todo cálculo monetário roda em código determinístico. Dinheiro trafega e é armazenado sempre em
   **centavos inteiros** (`Decimal` sem `float` no Python; `bigint` por divisão inteira no
   TypeScript). Datas de extrato são tratadas como **datas civis** (`AAAA-MM-DD`), sem conversão de
   fuso horário que volte um dia no Brasil. Respostas da IA passam por validação estrita item a
   item; categorias inventadas nunca entram no banco.
3. **Fronteiras arquiteturais travadas por testes automatizados:**
   No backend, `test_arquitetura_camadas.py` garante que `dominio`, `portas` e `aplicacao` nunca
   importem adaptadores. No frontend, `fronteira.test.ts` e o Biome garantem em lista branca que
   `src/nucleo/` é TypeScript puro (sem React, TanStack, Vite ou APIs do DOM) e `src/estilo/` é CSS
   puro — permitindo trocar o framework de UI no futuro reescrevendo apenas `src/ui/`.
4. **Qualidade, acessibilidade e privacidade no CI local:**
   Hooks de `pre-commit` bloqueiam extratos reais, bancos e chaves antes do commit; a suíte valida
   acessibilidade WCAG 2.1 AA com `axe-core`, orçamento de JS da 1ª visita (`≤ 180 KB gzip`),
   ausência de URLs externas no pacote de produção, erros padronizados em **RFC 7807** sem ecoar
   entradas inválidas e logs contendo apenas contagens, durações e rotas-template.

---

## Diagrama de casos de uso

O diagrama abaixo resume todas as interações disponíveis na versão final entre quem usa o sistema,
o processo *worker* em segundo plano e o provedor de IA (local ou em nuvem):

```mermaid
flowchart LR
    Usuario["Usuario (PC ou Celular PWA)"]
    Worker["Worker da Fila (2o plano)"]
    ProvedorIA["Servidor de IA (Local ou Nuvem)"]

    subgraph Sistema["Assistente Financeiro Local"]
        direction TB
        UC_Imp(["Importar extrato OFX ou CSV com perfil"])
        UC_Des(["Consultar historico e desfazer importacao"])
        UC_Pai(["Consultar painel mensal e alerta no vermelho"])
        UC_Evo(["Analisar evolucao de 12 meses com lacunas"])
        UC_Fil(["Filtrar transacoes, pendentes e duplicatas"])
        UC_Cor(["Corrigir categoria e gerar regra automatica"])
        UC_Cat(["Gerenciar categorias e regras ativas"])
        UC_Pwa(["Instalar app PWA e usar shell offline"])
        UC_Cla(["Classificar transacoes da fila em lotes"])
        UC_Rep(["Reprocessar transacoes sem categoria"])
    end

    Usuario --> UC_Imp
    Usuario --> UC_Des
    Usuario --> UC_Pai
    Usuario --> UC_Evo
    Usuario --> UC_Fil
    Usuario --> UC_Cor
    Usuario --> UC_Cat
    Usuario --> UC_Pwa
    Usuario --> UC_Rep

    UC_Imp -. "aplica regras e enfileira sobras" .-> UC_Cla
    UC_Rep -. "enfileira pendentes" .-> UC_Cla
    Worker --> UC_Cla
    UC_Cla --> ProvedorIA
```

---

## Arquitetura e separação entre Frontend e Backend

O repositório é um **monorepo com duas aplicações totalmente independentes**: `backend/` e
`frontend/`. Nenhuma pasta importa código da outra.

### Como `backend/` e `frontend/` são separados (e como conversam)

1. **Contrato único via OpenAPI (`/api/v1`):**
   O script `backend/scripts/exportar_openapi.py` gera o arquivo `frontend/openapi.json` sem
   precisar subir servidor nem abrir banco. A partir dele, `frontend/scripts/gerar-api.mjs` gera os
   tipos estáticos em `frontend/src/nucleo/api/schema.d.ts`. Se uma rota mudar no Python e o
   frontend não acompanhar, o `check` falha imediatamente.
2. **Em desenvolvimento (dois servidores, proxy de mesma origem):**
   O Vite roda em `127.0.0.1:5173` com recarregamento instantâneo e encaminha `/api` para o FastAPI
   em `127.0.0.1:8000`.
3. **Em produção / uso real (um único endereço, zero CORS):**
   `npm run build` compila o site estático em `frontend/dist/`. A variável `ASSISTENTE_FRONTEND_DIR`
   aponta a API para essa pasta: o próprio FastAPI passa a servir o site em `http://127.0.0.1:8000`
   com *fallback* SPA, cabeçalho `Content-Security-Policy` restritivo e proteção de `Host`/`Origin`.
   Sem `ASSISTENTE_FRONTEND_DIR`, o backend funciona puro como API.

```mermaid
flowchart LR
    subgraph Repo["Separacao de Contrato (Build / CI)"]
        direction LR
        PyApp["backend/ (FastAPI + Pydantic)"]
        OpenAPI["frontend/openapi.json (contrato gerado)"]
        TsSchema["frontend/src/nucleo/api/schema.d.ts"]
        PyApp -- "exportar_openapi.py" --> OpenAPI
        OpenAPI -- "npm run gerar:api" --> TsSchema
    end

    subgraph Exec["Execucao no Computador (127.0.0.1:8000)"]
        direction LR
        Dist["frontend/dist/ (HTML, CSS, JS, SW)"]
        FastAPI["assistente.api (/api/v1 + estaticos)"]
        Nav["Navegador / App PWA"]
        Dist -. "ASSISTENTE_FRONTEND_DIR" .-> FastAPI
        Nav -- "mesma origem (HTTP)" --> FastAPI
    end
```

### Visão geral em tempo de execução

```mermaid
flowchart LR
    subgraph PC["Seu computador (127.0.0.1)"]
        direction LR
        U["Navegador / PWA (celular ou PC)"]
        subgraph BE["backend/"]
            API["API FastAPI (/api/v1 + site estatico)"]
            W["Worker (fila de classificacao)"]
        end
        DB[("SQLite WAL (transacoes, regras, categorias, fila)")]
    end
    IA["IA compativel OpenAI (LM Studio local ou API em nuvem)"]

    U -- "HTTP /api/v1 (JSON)" --> API
    API --> DB
    W --> DB
    W -- "POST /v1/chat/completions" --> IA
    API -. "GET /v1/models (/saude)" .-> IA
```

### Backend: arquitetura hexagonal (portas e adaptadores)

As dependências apontam **sempre para dentro**: o domínio contém apenas regras financeiras puras na
biblioteca padrão do Python e desconhece SQLite, FastAPI ou IA.

```mermaid
flowchart TB
    subgraph AD["adaptadores/ (detalhes trocaveis)"]
        HTTP["api/ (FastAPI, DTOs, RFC 7807, estaticos)"]
        SQL["sqlite/ (conexao WAL, migracoes, repositorios, fila)"]
        LEI["leitores/ (OFX, CSV + perfis TOML)"]
        IAA["ia/ (cliente compativel OpenAI, IA falsa de testes)"]
    end
    subgraph APP["aplicacao/ (casos de uso)"]
        UC["importar_extrato · classificar · corrigir_categoria · resumo · meses · categorias"]
    end
    subgraph PO["portas/ (interfaces Protocol)"]
        P["Repositorio* · UnidadeDeTrabalho · Fila · LeitorExtrato · ClassificadorIA"]
    end
    subgraph DO["dominio/ (regras puras)"]
        D["Transacao · Categoria · Regra · Dinheiro · metricas · normalizacao"]
    end
    HTTP --> UC
    UC --> P
    UC --> D
    P --> D
    SQL -. "implementa" .-> P
    LEI -. "implementa" .-> P
    IAA -. "implementa" .-> P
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

### Fluxo completo de uma importação (sequência)

```mermaid
sequenceDiagram
    autonumber
    actor V as Voce
    participant S as Site / PWA
    participant A as API FastAPI
    participant B as SQLite
    participant W as Worker
    participant I as Servidor de IA

    V->>S: escolhe o extrato (.ofx ou .csv)
    S->>A: POST /api/v1/importacoes
    A->>A: valida, le o arquivo (OFX/CSV) e normaliza
    A->>B: grava transacoes novas e marca possiveis duplicatas
    A->>A: aplica regras ativas conhecidas
    A->>B: enfileira em lotes o que ficou sem categoria
    A-->>S: 201 ResumoImportacaoDto (novas, duplicadas, por regra, na fila)
    loop a cada 3 s, so enquanto houver tarefas ativas
        S->>A: GET /api/v1/tarefas e /saude
    end
    W->>B: reivindica atomicamente a proxima tarefa
    W->>I: envia lote (apenas id, sinal, descricao e categorias ativas)
    I-->>W: JSON com categoria e confianca
    W->>B: revalida categorias ativas e grava (baixa confianca vira pendente_revisao)
    S->>A: invalida cache e recarrega /resumo, /meses e /transacoes
```

### Frontend: camadas independentes de framework + PWA

```mermaid
flowchart LR
    PWA["pwa/ (Service Worker do shell; NetworkOnly em /api)"]
    UI["src/ui/ (React: casca, telas, componentes, graficos SVG, hooks)"]
    EST["src/estilo/ (CSS puro: fontes locais, tokens, estilos, transicoes)"]
    NUC["src/nucleo/ (TS puro: cliente RFC 7807, schema OpenAPI, dinheiro, datas)"]
    API[("API /api/v1")]

    UI --> NUC
    UI --> EST
    NUC --> API
    PWA -. "cache apenas estatico" .-> UI
```

---

## Arquitetura de pastas (versão final)

Na raiz ficam apenas as configurações globais do monorepo, as pastas independentes `backend/` e
`frontend/`, e (localmente no seu computador, fora do Git) a pasta privada `dados/`.

```text
assistente/
├── .gitattributes             # finais de linha (LF no frontend; exemplos comparados byte a byte)
├── .gitignore                 # bloqueia dados/, bancos SQLite/WAL, extratos (OFX/CSV/Excel/PDF), segredos e builds
├── .pre-commit-config.yaml    # CI local: segredos, ruff, pytest, contrato OpenAPI, tsc, biome, vitest
├── .github/assets/            # capturas de tela do README (geradas com extratos fictícios)
├── LICENSE                    # Licença MIT
├── README.md                  # documentação geral do projeto
├── backend/                   # aplicação Python 3.13: API HTTP + worker da fila (independente do front)
├── frontend/                  # aplicação Web/PWA em camadas: núcleo TS + CSS puro + UI React
└── dados/                     # (NÃO versionada) seu banco real, perfis CSV dos seus bancos e extratos
```

<details>
<summary><strong>backend/</strong> — arquitetura completa do servidor e do worker</summary>

```text
backend/
├── pyproject.toml                        # pacote Python, dependências e configuração de pytest e ruff
├── exemplos/                             # dados 100% FICTÍCIOS para desenvolvimento e testes
│   ├── esperado.json                     # gabarito determinístico dos extratos de exemplo
│   ├── extrato_exemplo.csv               # extrato CSV fictício ("Banco Exemplo")
│   ├── extrato_exemplo.ofx               # extrato OFX fictício
│   └── perfis_csv/
│       └── exemplo.toml                  # perfil TOML descrevendo as colunas do CSV de exemplo
├── scripts/
│   ├── exportar_openapi.py               # exporta o contrato OpenAPI para frontend/openapi.json (--verificar)
│   ├── gerar_exemplos.py                 # gera exemplos/ com semente fixa (--verificar)
│   ├── modelo_execucao_real.bat.txt      # modelo .bat para rodar com seus extratos reais no Windows
│   ├── pre_commit_pytest.py              # executa o pytest a partir de backend/ no pre-commit
│   └── verificar_arquivos_sensiveis.py   # impede commit de extratos (OFX/CSV/Excel/PDF), bancos, .env e chaves
├── src/assistente/
│   ├── __init__.py                       # versão do pacote
│   ├── api.py                            # ponto de entrada HTTP: python -m assistente.api
│   ├── worker.py                         # ponto de entrada da fila: python -m assistente.worker [--uma-vez]
│   ├── config.py                         # leitura validada de variáveis ASSISTENTE_* (padrões seguros)
│   ├── dominio/                          # núcleo puro (zero dependências externas)
│   │   ├── __init__.py
│   │   ├── analise.py                    # cubo do período (mês x categoria), totais, Total investido e metas proporcionais
│   │   ├── categoria.py                  # entidade Categoria, tipos (saída/entrada/neutra), flag de investimento e seed padrão
│   │   ├── dinheiro.py                   # parse BRL -> centavos int via Decimal (sem float/arredondamento)
│   │   ├── insights.py                   # "O que mudou": médias, metas, recorrentes (com total mensal) e maiores gastos
│   │   ├── metricas.py                   # resumo mensal determinístico e totais agregados por mês
│   │   ├── normalizacao.py               # normalizar_para_hash_v1 (congelada) e normalização de regras
│   │   ├── orcamento.py                  # meta mensal de gasto por categoria (centavos inteiros)
│   │   ├── regra.py                      # entidade Regra e derivação segura sem termos genéricos
│   │   └── transacao.py                  # entidade Transacao, Sinal, Estado e Origem
│   ├── portas/                           # contratos formais (typing.Protocol)
│   │   ├── __init__.py
│   │   ├── fila.py                       # protocolo da fila persistente de tarefas
│   │   ├── ia.py                         # ClassificadorIA: porta plugável para qualquer IA
│   │   ├── leitor_extrato.py             # protocolo de leitura de extratos (OFX/CSV)
│   │   └── repositorio.py                # repositórios e UnidadeDeTrabalho transacional
│   ├── aplicacao/                        # casos de uso orquestrando domínio e portas
│   │   ├── __init__.py
│   │   ├── analise.py                    # análise do período: cubo, comparativo com períodos anteriores e insights
│   │   ├── categorias.py                 # criar, renomear, ativar/desativar e excluir com remanejamento
│   │   ├── classificar.py                # classificação em lotes via fila com revalidação transacional
│   │   ├── corrigir_categoria.py         # correção manual, criação opcional de regra e reaplicação
│   │   ├── escolha_regra.py              # precedência determinística da regra mais específica
│   │   ├── importar_extrato.py           # importação atômica, deduplicação e detecção entre formatos
│   │   ├── meses.py                      # listagem de meses com movimento e totais consistentes
│   │   ├── orcamentos.py                 # definir, listar e remover metas por categoria
│   │   └── resumo.py                     # resumo mensal completo e exclusão segura de importação
│   └── adaptadores/                      # implementações concretas das portas
│       ├── __init__.py
│       ├── api/                          # adaptador HTTP FastAPI
│       │   ├── __init__.py
│       │   ├── app.py                    # fábrica criar_app (injeta banco, IA e rotas)
│       │   ├── dtos.py                   # contratos Pydantic de entrada e saída (centavos int)
│       │   ├── erros.py                  # respostas padronizadas RFC 7807 sem ecoar payloads
│       │   ├── log.py                    # middleware ASGI: log sanitizado, limites de upload, Host/Origin
│       │   └── rotas/
│       │       ├── __init__.py           # contexto e ciclo de vida por requisição
│       │       ├── categorias.py         # /api/v1/categorias e /api/v1/regras
│       │       ├── consultas.py          # /api/v1/contas, /transacoes, /resumo, /meses e /analise
│       │       ├── frontend.py           # serve o build estático em / com fallback SPA e CSP
│       │       ├── importacoes.py        # /api/v1/importacoes (upload multipart, lista e desfazer)
│       │       ├── orcamentos.py         # /api/v1/orcamentos (metas por categoria)
│       │       └── sistema.py            # /api/v1/saude, /tarefas, /classificacao/reprocessar e /perfis
│       ├── ia/
│       │   ├── __init__.py
│       │   ├── falsa.py                  # classificador falso configurável para testes offline
│       │   └── lmstudio.py               # cliente compatível OpenAI (LM Studio local ou API com Bearer)
│       ├── leitores/
│       │   ├── __init__.py
│       │   ├── csv.py                    # leitor CSV guiado por perfil (encodings e colunas flexíveis)
│       │   ├── ofx.py                    # leitor OFX seguro (defusedxml + proteção contra ReDoS)
│       │   └── perfil_csv.py             # parser e validador de perfis .toml
│       └── sqlite/
│           ├── __init__.py
│           ├── conexao.py                # conexão SQLite WAL, migrações, segredo HMAC local
│           ├── fila.py                   # reivindicação atômica, retentativas e recuperação de presas
│           ├── repositorios.py           # persistência SQLite e agregações indexadas
│           └── migracoes/
│               ├── 0001_inicial.sql          # schema inicial STRICT da fase 1
│               ├── 0002_indice_duplicatas.sql # índice parcial de possíveis duplicatas
│               ├── 0003_orcamentos_investimento.sql # metas por categoria e flag de investimento
│               └── 0004_resumo_diario.sql    # agregados diários para a análise por período
└── tests/                                # suíte automatizada (unitários, integração, fumaça e desempenho)
    ├── conftest.py
    ├── fumaca/
    │   └── test_ia_fumaca_local.py       # fumaça contra o modelo local real (-m ia_local)
    ├── integracao/
    │   ├── test_privacidade.py           # garante zero descrição/valor/conta em logs e erros HTTP
    │   ├── test_worker.py                # ciclo completo, sinais de parada e resiliência do worker
    │   ├── api/                          # testes de contrato HTTP, validação, borda e site estático
    │   ├── aplicacao/                    # testes dos casos de uso integrados ao SQLite
    │   └── sqlite/                       # testes de migrações, concorrência da fila, HMAC e índices
    ├── lento/
    │   ├── test_lento_analise.py         # /analise com 10.000 transações em 24 meses (desempenho)
    │   ├── test_lento_desempenho.py      # 1.000 importações < 2 s; /resumo p95 < 100 ms
    │   └── test_lento_meses.py           # /meses p95 < 100 ms com 10.000 transações em 24 meses
    └── unit/
        ├── test_arquitetura_camadas.py   # garante isolamento hexagonal entre camadas
        ├── test_config.py                # validação das variáveis de ambiente
        ├── test_exportar_openapi.py      # determinismo do contrato OpenAPI exportado
        ├── dominio/                      # dinheiro, entidades, métricas e normalização
        ├── ia/                           # cliente OpenAI-compatível e IA falsa
        └── leitores/                     # OFX, CSV e perfis TOML
```

</details>

<details>
<summary><strong>frontend/</strong> — arquitetura completa do site e PWA</summary>

```text
frontend/
├── README.md                         # guia técnico interno do frontend
├── package.json                      # scripts e dependências (React 18, Vite, TanStack Query, Biome, Vitest, Playwright)
├── package-lock.json                 # lockfile determinístico
├── biome.json                        # regras de lint, formatação e bloqueio de imports no núcleo
├── tsconfig.json                     # TypeScript strict (noUncheckedIndexedAccess)
├── tsconfig.nucleo.json              # compilação isolada do núcleo (types: [], sem DOM/Vite/Node)
├── vite.config.ts                    # build sem inline scripts, proxy /api em dev, plugin PWA e orçamento <= 180 KB gzip
├── vitest.config.ts                  # suíte unitária, componentes e acessibilidade
├── playwright.config.ts              # configuração dos testes ponta a ponta (E2E) contra API real + dados fictícios
├── playwright.capturas.config.ts     # gera as capturas do README (banco temporário, fora do `npm run e2e`)
├── index.html                        # documento raiz SPA + vínculo do manifesto e script síncrono inicial
├── openapi.json                      # contrato OpenAPI exportado pelo backend
├── pwa/                              # infraestrutura enxuta do PWA (zero Workbox)
│   ├── plugin.ts                     # gera dist/sw.js com hash do shell, audita URLs externas e valida orçamento gzip
│   └── sw.js                         # service worker: cache exclusivo do shell estático e NetworkOnly para /api
├── scripts/
│   ├── gerar-api.mjs                 # gera src/nucleo/api/schema.d.ts a partir de openapi.json (--check)
│   └── gerar-icones.mjs              # gera de forma determinística os ícones PNG/SVG instaláveis do PWA
├── public/
│   ├── tema-inicial.js               # aplica preferências salvas antes da 1ª pintura (compatível com CSP script-src 'self')
│   ├── manifest.webmanifest          # manifesto Web App instalável (ícones 192, 512 e maskable)
│   └── icones/                       # ícones estáticos do aplicativo (SVG, 192, 512, maskable, apple-touch-icon)
├── src/
│   ├── main.tsx                      # ponto único que conecta núcleo + estilo + UI + registro do service worker
│   ├── vite-env.d.ts                 # tipagem de ambiente do Vite
│   ├── estilo/                       # CSS puro reutilizável (zero CSS-in-JS, zero CDN externa)
│   │   ├── fontes.css                # fontes locais woff2 (@fontsource), com algarismos tabulares
│   │   ├── tokens.css                # escala tipográfica, espaçamentos, raios, bordas e durações
│   │   ├── temas.css                 # variáveis semânticas de superfície, texto, destaque e séries de gráficos
│   │   ├── base.css                  # reset, foco visível e utilitários acessíveis
│   │   └── movimento.css             # View Transitions suaves respeitando prefers-reduced-motion
│   ├── nucleo/                       # TypeScript 100% puro (sem React, sem Vite, sem window)
│   │   ├── index.ts                  # fachada pública do núcleo
│   │   ├── preferencias.ts           # allowlist estrita de chaves permitidas no localStorage (tema, menu e boas-vindas)
│   │   ├── tema.ts                   # resolução e persistência segura da preferência visual
│   │   ├── api/
│   │   │   ├── cliente.ts            # fetch com timeout, AbortSignal e tradução segura de erros RFC 7807
│   │   │   ├── endpoints.ts          # funções fortemente tipadas para cada endpoint de /api/v1
│   │   │   └── schema.d.ts           # tipos gerados automaticamente do openapi.json
│   │   ├── dominio/
│   │   │   ├── datas.ts              # aritmética de datas civis AAAA-MM-DD sem new Date
│   │   │   ├── dinheiro.ts           # formatação exata de centavos em R$ via bigint
│   │   │   ├── insights.ts           # frases em pt-BR dos destaques ("O que mudou") a partir do tipo e dos números do backend
│   │   │   ├── meses.ts              # mês padrão, períodos parciais, janela de evolução com lacunas e rotas filtradas
│   │   │   ├── orcamentos.ts         # validação e formatação das metas por categoria
│   │   │   ├── periodo.ts            # período por mês ou intervalo, atalhos do calendário e filtros cruzados na URL
│   │   │   ├── selecao.ts            # seleciona (sem somar) cartões, séries, metas e destaques do cubo do /analise
│   │   │   ├── transacoes.ts         # serialização de filtros na URL (incluindo duplicatas), rótulos e mensagens
│   │   │   ├── importacao.ts         # validação prévia de arquivo (.ofx/.csv <= 5 MB) e cálculo de progresso da fila
│   │   │   ├── categorias.ts         # agrupamento por tipo, destinos válidos de migração e mapeamento de erros
│   │   │   └── variacao.ts           # variação percentual e formatação dos percentuais para exibição
│   │   └── estado/
│   │       ├── chaves.ts             # fábrica pura de chaves de cache
│   │       ├── invalidacao.ts        # matriz declarativa de invalidação após mutações e fim de fila
│   │       └── polling.ts            # regras de intervalo de /tarefas (3 s ativo) e /saude (30 s / 3 s)
│   └── ui/                           # camada React (a única a reescrever caso troque de framework)
│       ├── app/                      # casca, roteamento lazy e provedores globais
│       │   ├── App.tsx               # rotas sob demanda, provedores e conexão viva com /saude
│       │   ├── Casca.tsx             # cabeçalho, barra inferior (mobile), lateral retrátil (PC) e banner offline
│       │   ├── Casca.module.css
│       │   ├── ErroDaApp.tsx         # fronteira de erro amigável em português
│       │   ├── ErroDaApp.module.css
│       │   ├── IndicadorSaude.tsx    # status em tempo real da API, da IA e da fila no topo
│       │   ├── IndicadorSaude.module.css
│       │   ├── SeletorTema.tsx       # seletor acessível de aparência
│       │   ├── SeletorTema.module.css
│       │   ├── avisos.tsx            # região viva ARIA para notificações rápidas (toasts)
│       │   ├── consultas.ts          # configuração do QueryClient e política de retry
│       │   ├── contexto.ts           # injeção de ClienteApi
│       │   ├── cor-da-barra.ts       # sincroniza meta theme-color do navegador/PWA
│       │   ├── menu.tsx              # estado persistido da barra lateral retrátil
│       │   ├── online.ts             # detecção reativa de conectividade
│       │   └── tema.tsx              # provedor de aparência sincronizado entre abas
│       ├── componentes/              # sistema de componentes próprios e acessíveis
│       │   ├── index.ts
│       │   ├── Aviso.tsx             # alertas inline e banner sem conexão
│       │   ├── BarraProgresso.tsx    # barra de meta (ok, atenção, estourou) com texto e cor
│       │   ├── Botao.tsx             # botões com estado carregando e prevenção de duplo envio
│       │   ├── BotaoCalendario.tsx   # seletor de período com atalhos e datas validadas
│       │   ├── Campo.tsx             # inputs e seletores rotulados com mensagens de erro associadas
│       │   ├── Cartao.tsx            # regiões nomeadas de conteúdo
│       │   ├── CartaoMetrica.tsx     # destaque numérico tabular com selo semântico
│       │   ├── ChipsFiltro.tsx       # filtros ativos do Painel, removíveis um a um ou todos
│       │   ├── Dialogo.tsx           # modal de confirmação com foco inicial seguro em "Cancelar"
│       │   ├── Estados.tsx           # estados vazios acionáveis e erro com retentativa
│       │   ├── Folha.tsx             # bottom sheet no celular / painel lateral no desktop
│       │   ├── Icone.tsx             # ícones vetoriais próprios do projeto
│       │   ├── Selo.tsx              # badges semânticos com ícone + texto (cor nunca sozinha)
│       │   ├── Skeleton.tsx          # placeholders com dimensões fixas (zero CLS)
│       │   ├── Sparkline.tsx         # minigráfico de tendência dos cartões
│       │   ├── foco.ts               # armadilha e restauração de foco em camadas modais
│       │   └── presenca.ts           # animações de entrada/saída e suporte a menos movimento
│       ├── graficos/                 # visualizações financeiras em SVG puro (sem bibliotecas pesadas)
│       │   ├── index.ts
│       │   ├── BarrasHorizontais.tsx # gastos por categoria com tabela equivalente para leitores de tela
│       │   ├── BarrasMensais.tsx     # entradas vs. saídas com representação visual explícita de lacunas
│       │   ├── Graficos.module.css
│       │   └── escala.ts             # cálculo de domínio e marcas de eixo sem duplicidade
│       ├── hooks/                    # adaptadores finos entre o núcleo e o TanStack Query
│       │   ├── index.ts
│       │   ├── consultas.ts          # hooks de leitura e detecção de fila_concluida
│       │   ├── mutacoes.ts           # hooks de escrita canceláveis com invalidação automática
│       │   └── invalidar.ts          # executor das regras de invalidação do núcleo
│       └── telas/                    # as 4 áreas funcionais do aplicativo
│           ├── painel/               # Painel interativo: primeiros passos, cartões, evolução, gastos por categoria, metas e "O que mudou"
│           ├── transacoes/           # listagem paginada, filtros na URL, duplicatas e folha de correção
│           ├── importar/             # upload validado, resumo, progresso ao vivo da fila e desfazer
│           └── categorias/           # CRUD de categorias (com migração de transações) e gestão de regras
├── tests/                            # suíte Vitest + Testing Library + MSW + axe-core
│   ├── setup.ts
│   ├── estilo/                       # contraste WCAG AA, paleta e fontes locais
│   ├── nucleo/                       # testes puros (fronteira, dinheiro, datas, cliente, estado, domínio)
│   └── ui/                           # casca, componentes, gráficos, hooks, PWA e as 4 telas
├── e2e/                              # testes ponta a ponta com Playwright (fluxo completo e Painel interativo, com axe)
│   ├── apoio/                        # prepara um banco temporário com os extratos fictícios, via API
│   ├── fluxo-principal.spec.ts       # importar, corrigir, tema, PWA offline e privacidade
│   └── painel-interativo.spec.ts     # calendário, filtro cruzado, Limpar, Voltar ao mês e acessibilidade
└── capturas/                         # gera as capturas de tela do README (`npx playwright test -c playwright.capturas.config.ts`)
```

</details>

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

Neste modo, **nenhum dado sai do seu computador**.

#### Com o LM Studio (configuração padrão pronta para uso)
1. Abra o **LM Studio** (ou use a CLI `lms server start --port 1235` e `lms load qwen/qwen3.5-9b -c 2048 --parallel 1 --gpu max`) com o servidor local na porta `1235` (`http://127.0.0.1:1235/v1`).
2. Na raiz do projeto, suba o sistema:

#### No Windows (PowerShell)

```powershell
# Terminal 1 — Worker da fila de classificação (em backend/)
cd backend
.\.venv\Scripts\python -m assistente.worker

# Terminal 2 — API + Site estático na mesma origem (em backend/)
cd backend
$env:ASSISTENTE_FRONTEND_DIR = "..\frontend\dist"
.\.venv\Scripts\python -m assistente.api
```

#### No Windows (Git Bash)

```bash
# Terminal 1 — Worker da fila de classificação (em backend/)
cd backend
./.venv/Scripts/python -m assistente.worker

# Terminal 2 — API + Site estático na mesma origem (em backend/)
cd backend
export ASSISTENTE_FRONTEND_DIR="../frontend/dist"
./.venv/Scripts/python -m assistente.api
```

3. Abra **http://127.0.0.1:8000** no navegador (e clique em *Instalar aplicativo* na barra do
   navegador se quiser usá-lo como PWA).

> **Usando outro servidor local (ex.: Ollama ou `llama.cpp`):** aponte `ASSISTENTE_IA_URL` (por
> exemplo `http://localhost:11434/v1`), `ASSISTENTE_IA_MODELO` (ex.: `qwen2.5:7b`) e defina
> `ASSISTENTE_IA_PREFILL=0` (o prefill `<think></think>` é uma otimização específica para desligar o
> raciocínio longo do Qwen 3.5 no LM Studio).

---

### 2. Usando com IA em Nuvem / por Assinatura (API compatível com OpenAI)

Se o seu computador não tiver GPU ou você preferir usar um modelo em nuvem (OpenAI, OpenRouter,
Groq, Together ou qualquer endpoint compatível com `/v1/chat/completions`), configure as quatro
variáveis da IA no ambiente antes de subir a API e o *worker*:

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
> - `ASSISTENTE_IA_CHAVE` fica protegida fora de `repr`, logs e mensagens de erro. **Nunca grave sua
>   chave em arquivos versionados pelo Git.**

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

# 2. Worker da fila
cd backend && .venv/Scripts/python -m assistente.worker

# 3. Vite em http://127.0.0.1:5173 (proxy /api -> 127.0.0.1:8000)
cd frontend && npm run dev
```

> Acesse sempre por `127.0.0.1` (não por IP da rede local): o middleware de segurança recusa
> cabeçalhos `Host`/`Origin` não autorizados.

---

## Configuração por variáveis de ambiente

Nenhum caminho absoluto é fixo no código; toda a configuração vem do ambiente:

| Variável | Padrão | Descrição |
|---|---|---|
| `ASSISTENTE_DB_PATH` | `exemplos/dev.db` | Caminho do arquivo SQLite (o segredo HMAC fica ao lado em `*.segredo`). |
| `ASSISTENTE_PERFIS_DIR` | `exemplos/perfis_csv` | Pasta com os perfis `.toml` de leitura de CSV. |
| `ASSISTENTE_FRONTEND_DIR` | *(vazio)* | Pasta do site compilado (`frontend/dist`); vazio expõe apenas a API. |
| `ASSISTENTE_IA_URL` | `http://127.0.0.1:1235/v1` | Endpoint base compatível com OpenAI (`/models` e `/chat/completions`). |
| `ASSISTENTE_IA_MODELO` | `qwen/qwen3.5-9b` | Identificador do modelo no servidor local ou no provedor em nuvem. |
| `ASSISTENTE_IA_CHAVE` | *(vazio)* | Chave `Bearer` opcional para provedores de IA em nuvem (nunca registrada em logs). |
| `ASSISTENTE_IA_PREFILL` | `1` | `1` envia prefill `<think></think>` (rápido no Qwen 3.5 local); use `0` em APIs na nuvem ou outros modelos. |
| `ASSISTENTE_IA_TIMEOUT` | `180` | Tempo máximo (em segundos, `1..3600`) de espera por lote na chamada à IA. |
| `ASSISTENTE_IA_LOTE` | `5` | Quantidade de transações por lote enviado à IA (`1..10`). |
| `ASSISTENTE_HOST` | `127.0.0.1` | Interface de rede da API (mantenha `127.0.0.1` para acesso exclusivamente local). |
| `ASSISTENTE_PORTA` | `8000` | Porta TCP onde a API (e o site em produção) escutam. |
| `ASSISTENTE_SEGREDO` | *(opcional)* | Segredo HMAC para mascaramento de contas; se omitido, um é gerado automaticamente ao lado do banco. |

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
npm test                  # Vitest (núcleo, componentes, 4 telas, MSW e axe-core)
npm run build             # build de produção + auditoria de URLs + orçamento <= 180 KB gzip
npx playwright test       # testes ponta a ponta (E2E) no navegador
npx playwright test -c playwright.capturas.config.ts   # regenera as capturas de .github/assets/ (após o build)

# Raiz do monorepo (CI local completo)
backend/.venv/Scripts/pre-commit run --all-files
```

**Atualizando o contrato entre Backend e Frontend:** sempre que alterar rotas ou DTOs em
`backend/src/assistente/adaptadores/api/`, execute:

```sh
cd backend  && .venv/Scripts/python scripts/exportar_openapi.py
cd frontend && npm run gerar:api
```

---

## Privacidade e segurança

- **Isolamento local por padrão:** a API escuta apenas em `127.0.0.1`, valida allowlist de `Host`
  (contra *DNS rebinding*) e `Origin` em métodos de escrita (contra *CSRF*), e entrega o HTML com
  `Content-Security-Policy` estrita (`default-src 'self'; frame-ancestors 'none'`).
- **Zero vazamento em erros e logs:** respostas de erro seguem **RFC 7807** sem incluir o valor
  rejeitado; exceções de CSV informam apenas linha e coluna; logs registram somente método,
  rota-template, status HTTP e duração.
- **Proteção de contas e uploads:** números completos de conta nunca são gravados (identificação via
  `HMAC-SHA256` com segredo local e exibição apenas dos 4 últimos dígitos); nomes de arquivos de
  upload são descartados; leitores bloqueiam entidades XML externas (`defusedxml`) e *ReDoS*.
- **Navegador limpo:** `localStorage` aceita apenas preferências visuais em lista branca; o *service
  worker* aplica `NetworkOnly` em `/api/*` para que nenhum dado financeiro fique em `Cache Storage`;
  fontes são servidas localmente sem chamadas a CDNs ou terceiros.
- **Trava contra commits acidentais:** `.gitignore` e `verificar_arquivos_sensiveis.py` (hook de
  `pre-commit`, coberto por testes) bloqueiam `dados/`, bancos `.db`/WAL, extratos e planilhas
  (`.ofx`, `.qfx`, `.csv`, `.tsv`, `.xls`, `.xlsx`, `.ods`, `.pdf`), `.env`, chaves e arquivos
  `*.segredo`. A única exceção são os extratos fictícios de `backend/exemplos/`.

---

## Roadmap

1. **Fase 1 — Finanças (versão atual):** importação OFX/CSV, regras, fila resiliente, IA plugável
   (local ou nuvem), métricas mensais, evolução com lacunas, **Painel interativo** (filtro cruzado,
   calendário de períodos, metas por categoria, Total investido e destaques "O que mudou") com
   boas-vindas guiadas e aplicativo web/PWA completo.
2. **Fase 2 — Mercado e investimentos:** acompanhamento de indicadores e notícias relevantes
   filtradas com cálculos determinísticos de renda fixa e mercado.
3. **Fase 3 — Mensagens e resumos matinais:** envio automático de resumos diários no celular.
4. **Fase 4 — Assistente conversacional:** perguntas em linguagem natural sobre os seus gastos
   respondidas pela IA ancorada nas funções determinísticas do domínio.
5. **Fase 5 — Pesquisa e comparação de preços:** apoio inteligente a compras recorrentes.
6. **Fase 6 — Modo família e servidor doméstico 24h:** múltiplos perfis com permissões, acesso
   remoto privado (Tailscale) e alertas proativos antes de fechar o mês no vermelho.

## Licença

Distribuído sob a **Licença MIT**: você pode usar, copiar, modificar e redistribuir o código,
inclusive para fins comerciais, desde que mantenha o aviso de copyright e a licença. O software é
fornecido "como está", sem garantias. Veja o texto completo em [`LICENSE`](LICENSE).
