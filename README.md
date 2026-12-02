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
  inteligência artificial separa os gastos em categorias (mercado, transporte, contas, lazer…) e o
  app aprende com as suas correções.
- **Garantir privacidade:** o app, o banco de dados e os extratos ficam no seu computador. Não há
  cadastro, servidor de terceiros nem anúncio.

## E a inteligência artificial?

O projeto foi pensado para usar uma **IA que roda no seu próprio computador** (por exemplo, com o
LM Studio). É o caminho recomendado: assim **nada** sai da sua máquina.

Mas **quem usa escolhe a IA.** Se preferir, dá para apontar o app para outro servidor ou modelo,
inclusive um serviço de IA por assinatura. Só lembre: com uma IA na nuvem, as descrições das
transações (ex.: "MERCADO X") são enviadas para esse serviço. É uma escolha sua.

## Para quem é

Para qualquer pessoa ou família que queira organizar as finanças sem planilha e sem entregar os
próprios dados. Também para quem gosta de ter as próprias ferramentas. Funciona no navegador do PC
e do celular e pode ser instalado como app (PWA).

## Como é usar no dia a dia

1. Baixe o extrato do mês no site do seu banco (arquivo OFX ou CSV).
2. Abra o app e arraste o arquivo para a tela **Importar**.
3. O app classifica sozinho o que já conhece pelas suas regras. O resto, a IA separa em categorias
   em segundo plano.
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
transações com regras e com uma **IA (local por padrão)**, calcula as métricas do mês e mostra tudo
num site/PWA feito para o celular.

> **Com a IA local (padrão), nenhum dado financeiro sai do computador.** A API escuta só em
> `127.0.0.1`, o banco é um arquivo SQLite local e a IA é um modelo rodando na sua máquina
> (ex.: LM Studio). Veja [Sobre a IA](#sobre-a-ia) para usar outro modelo.

- [O que faz](#o-que-faz)
- [Status](#status)
- [Arquitetura](#arquitetura)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Instalação](#instalação)
- [Configuração](#configuração)
- [Sobre a IA](#sobre-a-ia)
- [Desenvolvimento e testes](#desenvolvimento-e-testes)
- [Privacidade e segurança](#privacidade-e-segurança)
- [Roadmap](#roadmap)

---

## O que faz

| Recurso | Descrição |
|---|---|
| **Importar extratos** | OFX e CSV (o formato de cada banco é descrito num *perfil* `.toml`). Detecta arquivo já importado, transações repetidas e possíveis duplicatas entre formatos. Importação pode ser desfeita. |
| **Classificar** | Primeiro por **regras** (ex.: "MERCADO X" → Mercado); o que sobra vai para uma **fila** processada pela IA, com nível de confiança. Classificações incertas ficam "para revisar". |
| **Corrigir e aprender** | Ao corrigir a categoria de uma transação, o app pode criar uma regra e reaplicá-la às transações parecidas. |
| **Métricas do mês** | Entradas, saídas, saldo do mês, gastos por categoria e o alerta **"no vermelho"** (saídas maiores que entradas). |
| **Histórico** | Evolução mês a mês, inclusive com extratos antigos e meses parciais. Meses sem extrato aparecem como **lacuna**, nunca como zero. |
| **Site / PWA** | Feito primeiro para o celular, acessível (WCAG AA) e instalável. |

## Status

Em desenvolvimento ativo, na **fase 1** (finanças).

| Parte | Situação |
|---|---|
| Backend: importação, regras, fila, IA, métricas, API | ✅ pronto (700+ testes) |
| Frontend: base, componentes, gráficos, animações, contrato da API | ✅ pronto |
| Frontend: telas Painel, Transações, Importar e Categorias | ✅ prontas (480+ testes) |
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
        IA["IA (local por padrão)<br/>ex.: LM Studio, formato API da OpenAI"]
    end
    U -- "HTTP /api/v1 (JSON)" --> API
    API --> DB
    W --> DB
    W -- "/v1/chat/completions" --> IA
    API -. "GET /v1/models (para o /saude)" .-> IA
```

A IA fica dentro do computador na configuração padrão; quem usa pode apontá-la para outro servidor
(veja [Sobre a IA](#sobre-a-ia)).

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
        IAA["ia/<br/>cliente compatível OpenAI, IA falsa (testes)"]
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
    participant I as IA (local por padrão)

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
    EST["estilo/<br/>CSS puro: tokens,<br/>estilos globais, movimento"]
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

Estado da **fase 1 concluída**. Legenda: sem marcador = ✅ já existe · ⏳ previsto.

```text
.
├── .gitattributes             # finais de linha (LF no frontend; exemplos comparados byte a byte)
├── .gitignore                 # ignora dados/, bancos, extratos, segredos e builds
├── .pre-commit-config.yaml    # CI local: segredos, ruff, pytest, tsc, biome, vitest
├── README.md                  # este arquivo
├── backend/                   # Python 3.13: API + worker (detalhes abaixo)
├── frontend/                  # React 18 + Vite + TypeScript strict (detalhes abaixo)
└── dados/                     # (NÃO versionada) seu banco, perfis e extratos reais
```

<details>
<summary><strong>backend/</strong> — árvore completa</summary>

```text
backend/
├── pyproject.toml                        # pacote, dependências e config de pytest e ruff
├── exemplos/                             # tudo FICTÍCIO, para desenvolvimento e testes
│   ├── esperado.json                     # gabarito: o que os extratos de exemplo devem gerar
│   ├── extrato_exemplo.csv               # extrato CSV inventado ("Banco Exemplo")
│   ├── extrato_exemplo.ofx               # extrato OFX inventado
│   └── perfis_csv/
│       └── exemplo.toml                  # perfil que descreve o layout do CSV de exemplo
├── scripts/
│   ├── exportar_openapi.py               # exporta o contrato para frontend/openapi.json (--verificar)
│   ├── gerar_exemplos.py                 # gera os arquivos de exemplos/ (determinístico)
│   ├── modelo_execucao_real.bat.txt      # modelo .bat para rodar com os seus extratos (Windows)
│   ├── pre_commit_pytest.py              # roda o pytest a partir de backend/ (pre-commit)
│   └── verificar_arquivos_sensiveis.py   # bloqueia commit de extratos reais e segredos
├── src/assistente/
│   ├── __init__.py                       # versão do pacote
│   ├── api.py                            # python -m assistente.api (servidor HTTP)
│   ├── worker.py                         # python -m assistente.worker [--uma-vez]
│   ├── config.py                         # configuração só por variáveis de ambiente
│   ├── dominio/                          # regras puras, só biblioteca padrão
│   │   ├── __init__.py
│   │   ├── categoria.py                  # Categoria, tipos (saída/entrada/neutra) e lista padrão
│   │   ├── dinheiro.py                   # texto em R$ → centavos inteiros (Decimal, sem float)
│   │   ├── metricas.py                   # resumo do mês e totais por categoria
│   │   ├── normalizacao.py               # normaliza descrições (regras e deduplicação)
│   │   ├── regra.py                      # Regra: padrão de descrição + sinal → categoria
│   │   └── transacao.py                  # Transacao, seus estados e a origem da categoria
│   ├── portas/                           # interfaces (typing.Protocol)
│   │   ├── __init__.py
│   │   ├── fila.py                       # fila de tarefas de classificação
│   │   ├── ia.py                         # ClassificadorIA: a porta trocável da IA
│   │   ├── leitor_extrato.py             # bytes do arquivo → extrato lido
│   │   └── repositorio.py                # repositórios + unidade de trabalho
│   ├── aplicacao/                        # casos de uso (domínio + portas)
│   │   ├── __init__.py
│   │   ├── categorias.py                 # criar, renomear, ativar/desativar e excluir categorias
│   │   ├── classificar.py                # classificação pela IA em lotes, via fila
│   │   ├── corrigir_categoria.py         # correção manual que pode virar regra
│   │   ├── escolha_regra.py              # escolhe a regra vencedora (importação e reaplicação)
│   │   ├── importar_extrato.py           # importa OFX/CSV numa transação só (tudo ou nada)
│   │   ├── meses.py                      # meses com transações e seus totais
│   │   └── resumo.py                     # resumo do mês e desfazer importação
│   └── adaptadores/
│       ├── __init__.py
│       ├── api/                          # HTTP (FastAPI)
│       │   ├── __init__.py
│       │   ├── app.py                    # monta o app /api/v1 (injeta banco e IA)
│       │   ├── dtos.py                   # DTOs Pydantic (centavos int, datas ISO)
│       │   ├── erros.py                  # erros RFC 7807 sem detalhes internos
│       │   ├── log.py                    # middleware: log sem conteúdo, limites e proteções locais
│       │   └── rotas/
│       │       ├── __init__.py           # dependências comuns (sessão de banco, IA, config)
│       │       ├── categorias.py         # /categorias e /regras
│       │       ├── consultas.py          # /contas, /transacoes, /resumo, /meses
│       │       ├── frontend.py           # serve o site compilado na mesma origem (+ CSP)
│       │       ├── importacoes.py        # /importacoes: enviar, listar, desfazer
│       │       └── sistema.py            # /saude, /tarefas, /classificacao/reprocessar, /perfis
│       ├── ia/
│       │   ├── __init__.py
│       │   ├── falsa.py                  # IA falsa configurável (testes, sem rede)
│       │   └── lmstudio.py               # cliente /chat/completions (LM Studio ou compatível)
│       ├── leitores/
│       │   ├── __init__.py
│       │   ├── csv.py                    # leitor CSV guiado por perfil
│       │   ├── ofx.py                    # leitor OFX 1.x (SGML) e 2.x (XML)
│       │   └── perfil_csv.py             # carrega e valida o perfil .toml de um banco
│       └── sqlite/
│           ├── __init__.py
│           ├── conexao.py                # conexão, migrações, unidade de trabalho, segredo local
│           ├── fila.py                   # fila de tarefas em SQLite
│           ├── repositorios.py           # repositórios (conta identificada por HMAC)
│           └── migracoes/
│               ├── 0001_inicial.sql          # schema inicial da fase 1
│               └── 0002_indice_duplicatas.sql # índice parcial de possíveis duplicatas
└── tests/                                # só dados fictícios
    ├── conftest.py                       # fixtures compartilhadas
    ├── fumaca/
    │   └── test_ia_fumaca_local.py       # contra a IA local real (-m ia_local, manual)
    ├── integracao/
    │   ├── test_privacidade.py           # nada de descrição, valor ou conta em logs e erros
    │   ├── test_worker.py                # worker da fila
    │   ├── api/
    │   │   ├── apoio_api.py              # constantes e utilitários dos testes da API
    │   │   ├── conftest.py               # banco temporário + IA falsa
    │   │   ├── test_api_categorias.py    # /categorias e /regras
    │   │   ├── test_api_frontend.py      # site servido: SPA, CSP, cache, sem path traversal
    │   │   ├── test_api_importacoes.py   # enviar, listar e desfazer importações
    │   │   ├── test_api_meses.py         # /meses com os mesmos totais do /resumo
    │   │   ├── test_api_perfis.py        # /perfis só com nomes
    │   │   ├── test_api_resumo.py        # fluxo completo: importar → classificar → resumo
    │   │   ├── test_api_sistema.py       # /saude, /tarefas, reprocessar, OpenAPI, borda
    │   │   ├── test_api_transacoes.py    # filtros, paginação e correção
    │   │   └── test_api_validacao.py     # erros 422 nunca ecoam o valor enviado
    │   ├── aplicacao/
    │   │   ├── test_categorias.py        # casos de uso de categorias
    │   │   ├── test_classificar.py       # classificação em lotes via fila
    │   │   ├── test_corrigir.py          # correção que vira regra
    │   │   ├── test_importar.py          # importação de extratos
    │   │   └── test_resumo.py            # resumo do mês e desfazer importação
    │   └── sqlite/
    │       ├── test_sqlite_categorias.py # categorias padrão, categorias e regras
    │       ├── test_sqlite_contas.py     # identificação de contas por HMAC
    │       ├── test_sqlite_fila.py       # fila de tarefas
    │       ├── test_sqlite_migracoes.py  # migrações, pragmas, unidade de trabalho
    │       └── test_sqlite_transacoes.py # transações, importações e saldos
    ├── lento/                            # desempenho (-m lento)
    │   ├── test_lento_desempenho.py      # importar 1.000 em < 2 s; /resumo p95 < 100 ms
    │   └── test_lento_meses.py           # /meses p95 < 100 ms com 10.000 transações
    └── unit/
        ├── test_arquitetura_camadas.py   # domínio/portas/aplicação não importam adaptadores
        ├── test_config.py                # leitura das variáveis de ambiente
        ├── test_exportar_openapi.py      # exportação determinística do contrato
        ├── dominio/
        │   ├── test_dinheiro.py          # conversão de valores em R$
        │   ├── test_entidades.py         # entidades do domínio
        │   ├── test_metricas.py          # resumo do mês
        │   ├── test_metricas_totais.py   # totais iguais aos do resumo
        │   └── test_normalizacao.py      # normalização de descrições
        ├── ia/
        │   ├── test_ia_falsa.py          # IA falsa e tipos da porta
        │   └── test_ia_lmstudio.py       # cliente da IA com transporte simulado (sem rede)
        └── leitores/
            ├── test_leitor_csv.py        # leitor CSV
            ├── test_leitor_ofx.py        # leitor OFX
            └── test_leitor_perfil_csv.py # validação do perfil .toml
```

</details>

<details>
<summary><strong>frontend/</strong> — árvore completa</summary>

```text
frontend/
├── README.md                         # notas do frontend
├── package.json                      # dependências e scripts (dev, build, check, test, gerar:api)
├── package-lock.json                 # (gerado)
├── biome.json                        # lint e formatação (Biome)
├── tsconfig.json                     # TypeScript strict
├── tsconfig.nucleo.json              # compila só o núcleo, sem tipos do Vite/Node
├── vite.config.ts                    # build, proxy /api em dev e limite de 180 KB gzip
├── vitest.config.ts                  # configuração dos testes
├── playwright.config.ts              # ⏳ testes ponta a ponta
├── index.html                        # página única do site
├── openapi.json                      # contrato exportado pelo backend (gerado)
├── scripts/
│   └── gerar-api.mjs                 # openapi.json → src/nucleo/api/schema.d.ts (--check)
├── public/
│   ├── tema-inicial.js               # aplica preferências de aparência e do menu antes da 1ª pintura
│   ├── manifest.webmanifest          # ⏳ manifesto do PWA (nome, cores, ícones)
│   └── icones/                       # ⏳ ícones do app instalável
│                                     # ⏳ service worker: gerado no build (não versionado)
├── src/
│   ├── main.tsx                      # único ponto que liga núcleo + estilo + ui
│   ├── vite-env.d.ts                 # tipos das variáveis do Vite (VITE_API_BASE)
│   ├── estilo/                       # CSS puro, sem framework
│   │   ├── fontes.css                # fontes locais (woff2), sem requisição externa
│   │   ├── tokens.css                # tokens de design: tipografia, espaços, raios, sombras
│   │   ├── temas.css                 # variáveis de cor
│   │   ├── base.css                  # reset mínimo e estilos globais
│   │   └── movimento.css             # transição entre páginas (View Transitions)
│   ├── nucleo/                       # TypeScript puro (sem React, Vite nem window)
│   │   ├── index.ts                  # API pública do núcleo
│   │   ├── preferencias.ts           # preferências de interface no localStorage (lista branca)
│   │   ├── tema.ts                   # preferência de aparência (armazenamento injetado)
│   │   ├── api/
│   │   │   ├── cliente.ts            # cliente HTTP; erros RFC 7807 viram mensagens seguras
│   │   │   ├── endpoints.ts          # uma função tipada por rota de /api/v1
│   │   │   └── schema.d.ts           # tipos da API (gerado do openapi.json)
│   │   ├── dominio/
│   │   │   ├── datas.ts              # datas civis AAAA-MM-DD, sem fuso
│   │   │   ├── dinheiro.ts           # formatação de centavos (bigint, sem float)
│   │   │   ├── meses.ts              # regras do Painel: mês padrão, lacunas, links
│   │   │   ├── transacoes.ts         # filtros ↔ URL, rótulos e mensagem da correção
│   │   │   ├── importacao.ts         # validação do arquivo, mensagens e progresso da fila
│   │   │   └── categorias.ts         # agrupamento por tipo, destinos para mover, erros por campo
│   │   └── estado/
│   │       ├── chaves.ts             # chaves de cache como dados
│   │       ├── invalidacao.ts        # o que invalidar depois de cada mutação
│   │       └── polling.ts            # quando repetir /tarefas e /saude
│   └── ui/                           # React
│       ├── app/                      # casca do app
│       │   ├── App.tsx               # rotas (carregadas sob demanda) e provedores
│       │   ├── Casca.tsx             # cabeçalho, navegação (barra inferior / lateral), conteúdo
│       │   ├── Casca.module.css
│       │   ├── ErroDaApp.tsx         # página de erro inesperado
│       │   ├── ErroDaApp.module.css
│       │   ├── IndicadorSaude.tsx    # IA pronta/offline e pendências, no cabeçalho
│       │   ├── IndicadorSaude.module.css
│       │   ├── PaginaProvisoria.tsx  # página "em breve" das telas ainda não prontas
│       │   ├── PaginaProvisoria.module.css
│       │   ├── SeletorTema.tsx       # escolha de aparência (botões de rádio)
│       │   ├── SeletorTema.module.css
│       │   ├── avisos.tsx            # avisos temporários (toasts)
│       │   ├── consultas.ts          # QueryClient: não repete erros 4xx
│       │   ├── contexto.ts           # cliente da API injetado por contexto
│       │   ├── menu.tsx              # barra lateral retrátil (preferência salva)
│       │   ├── online.ts             # detecta navegador sem rede
│       │   └── tema.tsx              # contexto da preferência de aparência
│       ├── componentes/              # peças reutilizáveis e acessíveis
│       │   ├── index.ts              # exportações
│       │   ├── Aviso.tsx             # aviso em linha e banner offline
│       │   ├── Aviso.module.css
│       │   ├── Botao.tsx             # botão (primário, secundário, perigo, fantasma)
│       │   ├── Botao.module.css
│       │   ├── Campo.tsx             # campo de texto e seleção com rótulo
│       │   ├── Campo.module.css
│       │   ├── Cartao.tsx            # cartão que nomeia a própria região
│       │   ├── Cartao.module.css
│       │   ├── CartaoMetrica.tsx     # cartão de valor com variação e selo
│       │   ├── Dialogo.tsx           # diálogo de confirmação (foco inicial em "Cancelar")
│       │   ├── Dialogo.module.css
│       │   ├── Estados.tsx           # vazio e erro com nova tentativa
│       │   ├── Estados.module.css
│       │   ├── Folha.tsx             # folha modal: de baixo no celular, lateral no PC
│       │   ├── Folha.module.css
│       │   ├── Icone.tsx             # ícones de traço desenhados no projeto
│       │   ├── Selo.tsx              # selo (entrada, saída, alerta)
│       │   ├── Selo.module.css
│       │   ├── Skeleton.tsx          # carregando com tamanho fixo (sem salto de layout)
│       │   ├── Skeleton.module.css
│       │   ├── foco.ts               # foco preso em camadas modais
│       │   └── presenca.ts           # animações de entrada/saída e menos movimento
│       ├── graficos/                 # gráficos em SVG, sem biblioteca
│       │   ├── index.ts
│       │   ├── BarrasHorizontais.tsx # ranking (ex.: gastos por categoria)
│       │   ├── BarrasMensais.tsx     # entradas x saídas por mês, com lacunas
│       │   ├── Graficos.module.css
│       │   └── escala.ts             # proporções e marcas do eixo
│       ├── hooks/                    # ponte fina entre núcleo e TanStack Query
│       │   ├── index.ts
│       │   ├── consultas.ts          # leituras
│       │   ├── mutacoes.ts           # escritas (com invalidação do núcleo)
│       │   └── invalidar.ts          # aplica as regras de invalidação
│       └── telas/
│           ├── painel/
│           │   ├── index.tsx         # Painel do mês (mês escolhido pela URL)
│           │   ├── BlocoResumo.tsx   # cartões, avisos e gastos por categoria (/resumo)
│           │   ├── BlocoEvolucao.tsx # evolução de até 12 meses (/meses)
│           │   ├── mensagens.ts      # textos de erro dos blocos
│           │   └── Painel.module.css
│           ├── transacoes/
│           │   ├── index.tsx         # tela Transações: lista, filtros e correção
│           │   ├── Filtros.tsx       # mês, categoria, estado e busca
│           │   ├── ListaTransacoes.tsx # lista das transações
│           │   ├── FolhaCorrecao.tsx # corrigir categoria e criar regra
│           │   ├── useFiltrosDaUrl.ts # filtros guardados na URL
│           │   ├── useListaTransacoes.ts # consulta paginada mantendo itens anteriores
│           │   └── Transacoes.module.css
│           ├── importar/
│           │   ├── index.tsx         # tela Importar
│           │   ├── Envio.tsx         # arrastar/escolher o arquivo e enviar
│           │   ├── Resultado.tsx     # resumo da importação
│           │   ├── Fila.tsx          # progresso da classificação pela IA
│           │   ├── Historico.tsx     # importações anteriores e desfazer
│           │   ├── erros.ts          # mensagens de erro seguras
│           │   └── Importar.module.css
│           └── categorias/
│               ├── index.tsx         # tela Categorias e regras
│               ├── BlocoCategorias.tsx # categorias agrupadas por tipo
│               ├── BlocoRegras.tsx   # regras: ativar, desativar, excluir
│               ├── FolhaCategoria.tsx # criar e renomear
│               ├── FolhaMover.tsx    # excluir em uso: mover transações para outra
│               ├── SeletorDestino.tsx # destino agrupado (mesmo tipo primeiro)
│               ├── apoio.ts          # envios canceláveis e invalidação
│               └── Categorias.module.css
├── tests/                            # Vitest + Testing Library + MSW + axe (valores fictícios)
│   ├── setup.ts                      # limpeza entre testes
│   ├── estilo/
│   │   ├── cor.ts                    # cálculo de distância de cor (apoio)
│   │   ├── fontes.test.ts            # fontes locais, woff2, algarismos tabulares
│   │   └── temas.test.ts             # contraste WCAG AA das cores
│   ├── nucleo/
│   │   ├── cliente.test.ts           # cliente HTTP e erros
│   │   ├── datas.test.ts
│   │   ├── dinheiro.test.ts
│   │   ├── dinheiro-compacto.test.ts # valores curtos dos eixos
│   │   ├── endpoints-api.test.ts     # cada rota (ambiente Node)
│   │   ├── estado-cache.test.ts      # chaves, invalidação e polling
│   │   ├── fronteira.test.ts         # núcleo sem React/Vite (lista branca de imports)
│   │   ├── meses.test.ts
│   │   ├── preferencias.test.ts
│   │   ├── tema.test.ts              # preferência de aparência
│   │   ├── transacoes.test.ts
│   │   ├── importacao.test.ts
│   │   └── categorias.test.ts
│   └── ui/
│       ├── axe.ts                    # roda o axe e devolve violações legíveis
│       ├── movimento.ts              # simula prefers-reduced-motion
│       ├── App.test.tsx              # casca, navegação e rotas
│       ├── componentes.test.tsx
│       ├── escala.test.ts
│       ├── hooks-api.test.tsx
│       ├── presenca.test.tsx
│       └── telas/
│           ├── painel/
│           │   └── painel.test.tsx
│           ├── transacoes/
│           │   └── transacoes.test.tsx
│           ├── importar/
│           │   ├── handlers.ts       # API simulada (MSW) da tela
│           │   └── importar.test.tsx
│           └── categorias/
│               ├── servidor.ts       # API simulada (MSW) da tela
│               └── categorias.test.tsx
└── e2e/                              # ⏳ testes ponta a ponta (Playwright)
```

</details>

## Instalação

### Requisitos

- **Python 3.13+**
- **Node.js 22.12+**
- **Uma IA no formato da API da OpenAI** (opcional). Recomendado: **[LM Studio](https://lmstudio.ai/)**
  com um modelo de ~8–9B quantizado (ex.: Qwen 3.5 9B Q4_K_M) e o servidor local ligado. Sem IA, as
  regras continuam funcionando e a fila espera a IA ficar disponível.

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

# Worker da fila (precisa da IA ligada para classificar)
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
| `ASSISTENTE_IA_URL` | `http://localhost:1235/v1` | servidor de IA no formato da API da OpenAI |
| `ASSISTENTE_IA_MODELO` | `qwen/qwen3.5-9b` | modelo a usar |
| `ASSISTENTE_IA_CHAVE` | *(opcional)* | chave de API de uma IA de assinatura; nunca aparece em logs |
| `ASSISTENTE_IA_PREFILL` | `1` | `0` desliga o prefill `<think></think>` (só útil para o Qwen local) |
| `ASSISTENTE_HOST` | `127.0.0.1` | interface da API (mantenha local) |
| `ASSISTENTE_PORTA` | `8000` | porta da API |
| `ASSISTENTE_SEGREDO` | *(opcional)* | segredo local; sem ele, um é gerado ao lado do banco |

## Sobre a IA

O projeto foi pensado para uma **IA local** — é o padrão recomendado, com privacidade total. Mas
**quem usa escolhe a IA**:

- A classificação passa pela porta **`ClassificadorIA`** (`backend/src/assistente/portas/ia.py`),
  então o resto do app não depende de nenhum fornecedor.
- O adaptador atual fala o **formato da API da OpenAI** (`POST {ASSISTENTE_IA_URL}/chat/completions`
  e `GET {ASSISTENTE_IA_URL}/models` para saber se a IA está online). Basta mudar
  `ASSISTENTE_IA_URL` e `ASSISTENTE_IA_MODELO` para usar outro servidor ou modelo compatível
  (testado com o LM Studio; outros servidores no formato OpenAI devem funcionar da mesma forma).
- **IA de assinatura (chave de API):** defina `ASSISTENTE_IA_URL` (endereço do serviço, terminando em
  `/v1`), `ASSISTENTE_IA_MODELO`, `ASSISTENTE_IA_CHAVE` (enviada como `Authorization: Bearer ...`; nunca
  registrada em logs nem em erros) e `ASSISTENTE_IA_PREFILL=0` (serviços na nuvem costumam rejeitar o
  truque `<think></think>` usado com o Qwen local). Faça isso nas variáveis de ambiente/no seu `.bat`,
  nunca em arquivos versionados.
- **Atenção:** com uma IA na nuvem, as **descrições das transações** (e o sinal entrada/saída) saem do
  seu computador e vão para esse serviço, junto com os nomes das suas categorias. Valores, saldos e
  números de conta não são enviados. A escolha é de quem usa.

## Desenvolvimento e testes

```sh
# Backend (em backend/)
.venv/Scripts/python -m pytest                 # testes rápidos
.venv/Scripts/python -m pytest -m lento        # desempenho
.venv/Scripts/python -m pytest -m ia_local     # fumaça com a IA local real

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
- O navegador não guarda nada financeiro: só preferências de interface. O site não chama nenhum
  servidor de terceiros, e as fontes são locais.
- Com a IA local (padrão), nada sai do computador. Se quem usa apontar para uma IA na nuvem, as
  descrições das transações vão para esse serviço (veja [Sobre a IA](#sobre-a-ia)).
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
