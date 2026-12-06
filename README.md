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
- **Servir a família inteira, com privacidade entre as pessoas:** cada pessoa da casa entra com o
  próprio usuário e senha e vê só as próprias finanças. As contas ficam no seu computador.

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

A tela **Mercado** reúne indicadores do Banco Central, a sua lista de ativos, um comparativo em
base 100 contra o CDI, manchetes e o resumo do dia. Na captura, cotações, indicadores e manchetes
são inventados (rede simulada dos testes).

<p align="center">
  <img src=".github/assets/mercado-desktop-claro.png" alt="Tela Mercado no computador, tema claro: cartões de Selic, CDI, IPCA e dólar PTAX, gráfico comparativo em base 100 com o Ibovespa destacado e o CDI como referência, resumo do dia, lista de ativos e manchetes fictícias" width="100%">
</p>

Cada pessoa da casa **entra com o próprio usuário e senha**. Quem administra convida as outras
pessoas na tela **Pessoas**. Nas capturas, as contas são fictícias.

<table>
  <tr>
    <td width="30%" align="center">
      <img src=".github/assets/entrar-celular-escuro.png" alt="Tela Entrar no celular (390 px de largura), tema escuro: campos de usuário e senha, botão para mostrar a senha e orientações para quem esqueceu a senha ou recebeu um convite" width="100%">
    </td>
    <td width="70%" align="center">
      <img src=".github/assets/pessoas-desktop-claro.png" alt="Tela Pessoas no computador, tema claro: botão para gerar convite, um convite pendente com a validade e a lista de pessoas da casa com papel, último acesso e ações de tornar administrador, gerar código de redefinição e desativar" width="100%">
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
- [Mercado e notícias](#mercado-e-notícias)
- [Contas da família](#contas-da-família)
- [Como o projeto foi construído](#como-o-projeto-foi-construído)
- [Diagrama de casos de uso](#diagrama-de-casos-de-uso)
- [Arquitetura e separação entre Frontend e Backend](#arquitetura-e-separação-entre-frontend-e-backend)
- [Arquitetura de pastas (versão final)](#arquitetura-de-pastas-versão-final)
- [Instalação](#instalação)
- [Como utilizar (IA local, IA em nuvem ou sem IA)](#como-utilizar-ia-local-ia-em-nuvem-ou-sem-ia)
- [Acesso pelo celular com Tailscale](#acesso-pelo-celular-com-tailscale)
- [Atualizando uma instalação](#atualizando-uma-instalação)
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
| **Contas da família** | Cada pessoa entra com usuário e senha (Argon2id) e vê só as próprias transações, categorias, regras, metas e importações. Quem administra convida por um link de uso único, muda papéis, desativa acessos e gera códigos de redefinição de senha. Sessão de 20 dias em cookie `HttpOnly`, limite de tentativas de login e acesso pelo celular via Tailscale. Detalhes em [Contas da família](#contas-da-família). |
| **Mercado e notícias** | Indicadores oficiais (Selic, CDI, IPCA e dólar PTAX), uma **lista da casa** (todos veem, quem administra edita) e uma **lista pessoal** por pessoa (índices, ações, FIIs, ETFs, moedas) com variação no dia e em 12 meses, comparativo em base 100 contra o CDI com destaque cruzado entre gráfico e lista, manchetes dos feeds que você escolher e um **resumo do dia** cujos números são conferidos pelo código. Coleta agendada e guardada no SQLite, então a tela abre na hora e funciona sem internet. Detalhes em [Mercado e notícias](#mercado-e-notícias). |
| **PWA instalável** | Interface responsiva (celular primeiro, barra inferior no mobile e menu lateral retrátil no desktop), instalável como aplicativo, com *service worker* próprio que guarda **apenas o shell estático** (nunca respostas da API). |

---

## Mercado e notícias

A tela **Mercado** acompanha o cenário de investimentos sem misturar nada disso com os seus extratos.

### O que faz

- **Indicadores oficiais:** Selic meta, CDI, IPCA (no mês e acumulado em 12 meses) e dólar PTAX,
  com a data de referência de cada um e um selo de **desatualizado** quando o dado envelhece.
- **Lista da casa e lista pessoal:** a lista da casa começa com Ibovespa (`^BVSP`), dólar
  (`USDBRL=X`) e S&P 500 (`^GSPC`), todos veem e só quem administra muda (até 30 ativos). Cada
  pessoa tem também a **Minha lista**, que só ela vê (até 20 ativos). Os códigos seguem o padrão do
  Yahoo Finance (ex.: `PETR4.SA`). Cada ativo mostra o último fechamento, a variação no dia e em 12
  meses (com sinal e texto, não só cor) e um minigráfico. Um código que aparece em várias listas é
  coletado uma vez só.
- **Comparativo em base 100:** todos os ativos partem de 100 no início do período (1 mês, 6 meses,
  1 ano ou 5 anos), com o CDI acumulado como linha de referência. Tocar num ativo na lista ou na
  legenda destaca a linha dele no gráfico; o destaque e o período ficam na URL.
- **Manchetes:** título, link e data dos feeds RSS/Atom cadastrados por quem administra (valem
  para toda a casa; a lista começa vazia). O link abre o site original numa nova aba.
- **Resumo do dia:** ao fim de cada coleta, a IA escreve até 3 frases a partir de **fatos montados
  pelo código** (indicadores, variações e até 8 manchetes). Todo número do texto precisa aparecer
  literalmente nesses fatos; se algum não aparecer, se a resposta vier inválida ou se a IA estiver
  desligada, vale um resumo determinístico preenchido pelo próprio código. O resumo é guardado com
  os fatos usados, para conferência, e usa só a lista da casa.

Todas as contas (variações, base 100, IPCA e CDI acumulados, máxima queda) são feitas no backend,
em inteiros com precisão de 4 casas e `Decimal`, nunca em `float`. O navegador só formata.

### Quando a coleta acontece

O *worker* (o mesmo processo da fila de classificação) coleta tudo e guarda no SQLite:

- **Agendada:** em dias úteis, às **09:00** e às **18:30** (horário de Brasília, UTC−3 fixo);
- **Ao iniciar:** se a última coleta bem-sucedida tiver mais de 12 horas;
- **Sob demanda:** pelo botão **Atualizar agora**, que mostra o andamento e avisa se o *worker*
  estiver parado.

Um pedido manual junto com o agendado vira uma coleta só. Se uma fonte falhar, as outras seguem e a
tela mostra o último valor guardado com a data. Manchetes ficam 30 dias e cotações, 5 anos.

### Fontes externas e o que sai do seu computador

Fora uma IA em nuvem (só se você escolher uma), esta é a única parte do app que acessa a
internet, e só o *worker* faz isso (o navegador continua falando apenas com a API local; a CSP
bloqueia qualquer outra origem).

| Fonte | Endereço | O que é enviado |
|---|---|---|
| Banco Central (SGS, oficial) | `api.bcb.gov.br` | O código da série (`432` Selic meta, `4389` CDI, `433` IPCA, `1` PTAX) e um intervalo de datas. |
| Yahoo Finance (Chart v8, não oficial) | `query1.finance.yahoo.com` | O código de cada ativo das listas (da casa e pessoais, sem dizer de quem é; ex.: `^BVSP`) e o intervalo (`5y` na primeira vez, depois `1mo`). |
| Feeds RSS/Atom | o endereço de cada feed cadastrado | Um `GET` simples no endereço que você informou. |

- Todas as requisições são `GET` sem corpo, sem cookies e com um User-Agent genérico
  (`Mozilla/5.0`), sem nome, e-mail ou identificador. Como em qualquer acesso à internet, esses
  servidores veem o IP da sua conexão.
- **Nunca saem do PC:** transações, descrições, valores, saldos, categorias, metas, contas,
  perfis, usuários ou senhas. A lista de ativos é só de acompanhamento: o app não guarda posições nem quantidades.
- O teste `backend/tests/integracao/test_privacidade_rede.py` roda uma coleta completa com a rede
  interceptada e um banco cheio de textos e valores marcadores, e confere que só esses hosts são
  chamados, que caminhos e parâmetros trazem só códigos de série, tickers, intervalos e datas, e
  que nenhum marcador aparece em requisição alguma nem no texto enviado à IA do resumo do dia.
- **Resumo do dia com IA em nuvem:** se você configurar uma IA em nuvem, ela recebe só fatos
  públicos de mercado (indicadores, variações dos ativos da lista e títulos de manchetes). Com a IA
  local padrão, nada disso sai do PC.
- **Proteção da coleta:** só `https`, o endereço precisa resolver para um IP público (bloqueia
  rede local, *loopback* e *link-local*), no máximo 3 redirecionamentos (cada um revalidado),
  resposta de até 2 MB, 10 s por requisição e XML lido com `defusedxml`. Das manchetes guarda-se só
  o título em texto puro, o link e a data.

---

## Contas da família

Uma instalação serve a casa inteira. Cada pessoa tem usuário e senha próprios, e as contas ficam no
banco SQLite do seu computador (nada de cadastro em serviço externo).

### Papéis

| Papel | O que pode fazer |
|---|---|
| **Administra** | Tudo o que um membro faz e mais: convidar pessoas, revogar convites, mudar papéis, desativar ou reativar acessos, gerar códigos de redefinição de senha e editar a lista da casa e as fontes de notícias no Mercado. |
| **Membro** | Importar os próprios extratos, ver o próprio Painel, corrigir categorias, criar regras e metas, montar a própria lista de ativos e trocar a própria senha. |

Sempre existe pelo menos uma pessoa que administra: o app não deixa rebaixar nem desativar a
última.

### O que é de cada pessoa e o que é da casa

- **De cada pessoa (ninguém mais vê, nem quem administra):** transações, importações, contas
  bancárias, categorias, regras, metas, o Painel e a fila de classificação. Cada pessoa nova
  começa com as categorias padrão.
- **Da casa (todos veem):** indicadores, a lista da casa no Mercado, manchetes e o resumo do dia.
- O isolamento é aplicado no backend, em todas as consultas, e é coberto por testes de API e por
  um teste ponta a ponta com duas pessoas: uma não alcança os registros da outra nem pela URL nem
  pela API (o que não é seu responde como inexistente).

### Primeiro acesso

Na primeira vez que o app abre (ou logo depois de atualizar uma instalação antiga), ele pede para
criar a conta de quem administra. Esse passo **só funciona no próprio computador**, em
`http://127.0.0.1:8000`: ninguém na rede consegue "tomar" a instalação antes de você. Os extratos,
categorias e metas que já existiam passam a ser dessa conta, sem nenhuma outra ação.

### Convidar alguém

1. Quem administra abre **Pessoas** (no menu da conta) e toca em **Gerar convite**.
2. O app mostra o código e o link **uma vez só** (copie na hora). O convite vale por 24 horas e
   funciona uma vez.
3. A pessoa abre o link, escolhe o próprio usuário e senha e já entra. O código vai no fragmento do
   link (`#...`), que o navegador não envia ao servidor, e o app o apaga da barra de endereço.

Convites pendentes aparecem em **Pessoas** e podem ser revogados.

### Esqueceu a senha?

- **Um membro:** quem administra toca em **Gerar código de redefinição** na linha da pessoa e
  entrega o link (vale por 30 minutos). A pessoa cria uma senha nova, e todas as sessões dela são
  encerradas.
- **Quem administra (e não há outra pessoa que administre):** no próprio computador, gere o código
  pelo terminal e use-o na tela **Redefinir senha** (`http://127.0.0.1:8000/redefinir`):

  ```sh
  cd backend
  .venv/Scripts/python -m assistente.acesso redefinir-admin     # Linux/macOS: .venv/bin/python
  ```

  O código aparece só no terminal. O comando recusa rodar se a API estiver configurada para
  escutar fora do `127.0.0.1`.

### Sessão e senhas

- Senhas de 10 a 128 caracteres, guardadas só como hash **Argon2id**. Uma frase fácil de lembrar
  funciona bem.
- A sessão fica num cookie `HttpOnly` e `SameSite=Strict` (o JavaScript da página não consegue
  lê-lo) e vale enquanto o aparelho for usado: expira depois de **20 dias sem uso**.
- Em **Conta** você troca o nome e a senha, sai deste aparelho ou **sai de todos os aparelhos**
  (útil se perder o celular). Desativar uma pessoa também encerra todas as sessões dela na hora.
- **Limite de tentativas:** 5 senhas erradas para o mesmo usuário em 15 minutos bloqueiam novas
  tentativas desse usuário por um tempo; 30 falhas no total, no mesmo intervalo, bloqueiam todos os
  logins até a janela esvaziar. A tela mostra quanto falta.
- O app não guarda nada da conta no navegador: o `localStorage` continua só com as preferências
  visuais.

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

O diagrama abaixo resume as interações entre as pessoas da casa (cada uma vê só os próprios
registros; quem administra também cuida das contas), o processo *worker* em segundo plano e o
provedor de IA (local ou em nuvem):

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
        UC_Ent(["Entrar, trocar senha e sair de todos os aparelhos"])
        UC_Mer(["Acompanhar mercado: lista da casa e lista pessoal"])
        UC_Con(["Convidar pessoa e revogar convite"])
        UC_Pes(["Mudar papel, desativar e gerar codigo de redefinicao"])
    end

    Admin["Quem administra"]

    Usuario --> UC_Ent
    Usuario --> UC_Mer
    Admin --> UC_Con
    Admin --> UC_Pes
    Admin -. "tambem e usuario" .-> Usuario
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
        U["Navegador / PWA no PC"]
        TS["tailscale serve (HTTPS da tailnet)"]
        subgraph BE["backend/"]
            API["API FastAPI (/api/v1 + site estatico)"]
            W["Worker (classificacao e coleta de mercado)"]
        end
        DB[("SQLite WAL (usuarios, sessoes, transacoes, regras, categorias, fila, mercado)")]
    end
    IA["IA compativel OpenAI (LM Studio local ou API em nuvem)"]
    MK["BCB SGS, Yahoo Chart e feeds RSS (so codigos de series e tickers)"]
    CEL["Celular / PWA (opcional, na sua tailnet)"]

    U -- "HTTP /api/v1 (JSON)" --> API
    CEL -- "https://maquina.tailnet.ts.net" --> TS
    TS -- "proxy para 127.0.0.1:8000" --> API
    API --> DB
    W --> DB
    W -- "POST /v1/chat/completions" --> IA
    W -- "GET https (coleta agendada)" --> MK
    API -. "GET /v1/models (/saude)" .-> IA
```

### Backend: arquitetura hexagonal (portas e adaptadores)

As dependências apontam **sempre para dentro**: o domínio contém apenas regras financeiras puras na
biblioteca padrão do Python e desconhece SQLite, FastAPI ou IA.

```mermaid
flowchart TB
    subgraph AD["adaptadores/ (detalhes trocaveis)"]
        HTTP["api/ (FastAPI, DTOs, RFC 7807, sessao, limite de tentativas, estaticos)"]
        SQL["sqlite/ (conexao WAL, migracoes, repositorios por usuario, fila, acesso)"]
        LEI["leitores/ (OFX, CSV + perfis TOML)"]
        IAA["ia/ (cliente compativel OpenAI, IA falsa de testes)"]
        SEG["seguranca/ (Argon2id, tokens e codigos de uso unico)"]
    end
    subgraph APP["aplicacao/ (casos de uso)"]
        UC["importar_extrato · classificar · corrigir_categoria · resumo · meses · categorias · acesso"]
    end
    subgraph PO["portas/ (interfaces Protocol)"]
        P["Repositorio* · UnidadeDeTrabalho · Fila · LeitorExtrato · ClassificadorIA · Acesso · Senhas"]
    end
    subgraph DO["dominio/ (regras puras)"]
        D["Transacao · Categoria · Regra · Dinheiro · metricas · normalizacao · acesso"]
    end
    HTTP --> UC
    UC --> P
    UC --> D
    P --> D
    SQL -. "implementa" .-> P
    LEI -. "implementa" .-> P
    IAA -. "implementa" .-> P
    SEG -. "implementa" .-> P
```

### Modelo de domínio (UML)

```mermaid
classDiagram
    direction LR
    class Usuario {
        +int id
        +str login
        +str nome
        +Papel papel
        +str estado
    }
    class Papel {
        <<enumeration>>
        admin
        membro
    }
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
    Usuario "1" --> "*" Conta : dono
    Usuario "1" --> "*" Categoria : dono
    Usuario "1" --> "*" Regra : dono
    Usuario ..> Papel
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
│   ├── calibrar_argon2.py                # mede o custo do Argon2id nesta máquina (meta de 250 a 750 ms por hash)
│   ├── exportar_openapi.py               # exporta o contrato OpenAPI para frontend/openapi.json (--verificar)
│   ├── gerar_exemplos.py                 # gera exemplos/ com semente fixa (--verificar)
│   ├── modelo_execucao_real.bat.txt      # modelo .bat para rodar com seus extratos reais no Windows
│   ├── pre_commit_pytest.py              # executa o pytest a partir de backend/ no pre-commit
│   └── verificar_arquivos_sensiveis.py   # impede commit de extratos (OFX/CSV/Excel/PDF), bancos, .env e chaves
├── src/assistente/
│   ├── __init__.py                       # versão do pacote
│   ├── api.py                            # ponto de entrada HTTP: python -m assistente.api
│   ├── acesso.py                         # comando local: python -m assistente.acesso redefinir-admin
│   ├── worker.py                         # ponto de entrada da fila e da coleta agendada: python -m assistente.worker [--uma-vez]
│   ├── config.py                         # leitura validada de variáveis ASSISTENTE_* (padrões seguros)
│   ├── dominio/                          # núcleo puro (zero dependências externas)
│   │   ├── __init__.py
│   │   ├── acesso.py                     # login, nome, senha, papéis e códigos de uso único (espelhado no frontend)
│   │   ├── analise.py                    # cubo do período (mês x categoria), totais, Total investido e metas proporcionais
│   │   ├── briefing.py                   # fatos do resumo do dia, prompt enxuto e validação dos números da IA
│   │   ├── categoria.py                  # entidade Categoria, tipos (saída/entrada/neutra), flag de investimento e seed padrão
│   │   ├── dinheiro.py                   # parse BRL -> centavos int via Decimal (sem float/arredondamento)
│   │   ├── insights.py                   # "O que mudou": médias, metas, recorrentes (com total mensal) e maiores gastos
│   │   ├── mercado.py                    # séries em inteiros (e4), variações, base 100, IPCA/CDI acumulados, máxima queda e tickers
│   │   ├── metricas.py                   # resumo mensal determinístico e totais agregados por mês
│   │   ├── normalizacao.py               # normalizar_para_hash_v1 (congelada) e normalização de regras
│   │   ├── orcamento.py                  # meta mensal de gasto por categoria (centavos inteiros)
│   │   ├── regra.py                      # entidade Regra e derivação segura sem termos genéricos
│   │   └── transacao.py                  # entidade Transacao, Sinal, Estado e Origem
│   ├── portas/                           # contratos formais (typing.Protocol)
│   │   ├── __init__.py
│   │   ├── acesso.py                     # usuários, sessões e códigos de acesso (só hashes)
│   │   ├── fila.py                       # protocolo da fila persistente de tarefas (classificação e coleta)
│   │   ├── ia.py                         # ClassificadorIA e RedatorIA: portas plugáveis para qualquer IA
│   │   ├── leitor_extrato.py             # protocolo de leitura de extratos (OFX/CSV)
│   │   ├── mercado.py                    # fontes de indicadores, cotações e notícias e repositório de mercado
│   │   ├── repositorio.py                # repositórios e UnidadeDeTrabalho transacional (sempre no escopo de um usuário)
│   │   └── senhas.py                     # hash de senha e geração de códigos e tokens
│   ├── aplicacao/                        # casos de uso orquestrando domínio e portas
│   │   ├── __init__.py
│   │   ├── acesso.py                     # primeiro admin, sessão, convites, pessoas, redefinição e troca de senha
│   │   ├── agendador.py                  # janelas da coleta (dias úteis 09:00 e 18:30, UTC−3) sem enfileirar duas vezes
│   │   ├── analise.py                    # análise do período: cubo, comparativo com períodos anteriores e insights
│   │   ├── briefing.py                   # gera e grava o resumo do dia ao fim de cada coleta
│   │   ├── categorias.py                 # criar, renomear, ativar/desativar e excluir com remanejamento
│   │   ├── classificar.py                # classificação em lotes via fila com revalidação transacional
│   │   ├── coletar_mercado.py            # coleta BCB/Yahoo/RSS em paralelo (até 4), isolando falhas por fonte
│   │   ├── corrigir_categoria.py         # correção manual, criação opcional de regra e reaplicação
│   │   ├── escolha_regra.py              # precedência determinística da regra mais específica
│   │   ├── importar_extrato.py           # importação atômica, deduplicação e detecção entre formatos
│   │   ├── mercado.py                    # leitura da tela Mercado: indicadores, ativos, séries em base 100 e estados
│   │   ├── meses.py                      # listagem de meses com movimento e totais consistentes
│   │   ├── orcamentos.py                 # definir, listar e remover metas por categoria
│   │   └── resumo.py                     # resumo mensal completo e exclusão segura de importação
│   └── adaptadores/                      # implementações concretas das portas
│       ├── __init__.py
│       ├── api/                          # adaptador HTTP FastAPI
│       │   ├── __init__.py
│       │   ├── app.py                    # fábrica criar_app (injeta banco, IA e rotas)
│       │   ├── dtos.py                   # contratos Pydantic de entrada e saída (centavos int)
│       │   ├── dtos_acesso.py            # contratos de acesso, convites e pessoas
│       │   ├── erros.py                  # respostas padronizadas RFC 7807 sem ecoar payloads
│       │   ├── limite.py                 # limite de tentativas (por login, global e de códigos) em janela de 15 min
│       │   ├── log.py                    # middleware ASGI: log sanitizado, limites de upload, Host/Origin
│       │   └── rotas/
│       │       ├── __init__.py           # contexto por requisição, sessão obrigatória (negar por padrão) e cookie
│       │       ├── acesso.py             # /api/v1/acesso/estado, /acesso/primeiro-admin, /sessao e /eu
│       │       ├── categorias.py         # /api/v1/categorias e /api/v1/regras
│       │       ├── consultas.py          # /api/v1/contas, /transacoes, /resumo, /meses e /analise
│       │       ├── frontend.py           # serve o build estático em / com fallback SPA e CSP
│       │       ├── importacoes.py        # /api/v1/importacoes (upload multipart, lista e desfazer)
│       │       ├── mercado.py            # /api/v1/mercado, /mercado/serie, /mercado/ativos, /noticias, /briefing
│       │       ├── orcamentos.py         # /api/v1/orcamentos (metas por categoria)
│       │       ├── pessoas.py            # /api/v1/convites, /usuarios e /redefinicoes (convites e gestão, só admin)
│       │       └── sistema.py            # /api/v1/saude, /tarefas, /classificacao/reprocessar e /perfis
│       ├── ia/
│       │   ├── __init__.py
│       │   ├── falsa.py                  # classificador e redator falsos configuráveis para testes offline
│       │   ├── lmstudio.py               # cliente compatível OpenAI (LM Studio local ou API com Bearer)
│       │   ├── openai_comum.py           # partes comuns do protocolo /chat/completions
│       │   └── redator_lmstudio.py       # redator do resumo do dia (mesmo servidor de IA)
│       ├── mercado/                      # coletores de rede (só GET, só códigos de séries e tickers)
│       │   ├── __init__.py
│       │   ├── bcb_sgs.py                # Banco Central SGS: Selic, CDI, IPCA e PTAX
│       │   ├── rede_segura.py            # https, IP público, redirecionamentos revalidados, 2 MB, 10 s
│       │   ├── rss.py                    # RSS 2.0/Atom via defusedxml: só título, link e data
│       │   └── yahoo_chart.py            # Yahoo Finance Chart v8: fechamentos diários por ticker
│       ├── seguranca/
│       │   ├── __init__.py
│       │   ├── codigos.py                # tokens de sessão e códigos com `secrets` (o banco guarda só o sha256)
│       │   └── senhas.py                 # Argon2id (64 MiB) com limite de hashes simultâneos
│       ├── leitores/
│       │   ├── __init__.py
│       │   ├── csv.py                    # leitor CSV guiado por perfil (encodings e colunas flexíveis)
│       │   ├── ofx.py                    # leitor OFX seguro (defusedxml + proteção contra ReDoS)
│       │   └── perfil_csv.py             # parser e validador de perfis .toml
│       └── sqlite/
│           ├── __init__.py
│           ├── acesso.py                 # usuários, sessões e códigos de acesso
│           ├── conexao.py                # conexão SQLite WAL, migrações (com cópia .bak quando pedem), segredo HMAC local
│           ├── fila.py                   # reivindicação atômica (por tipo), retentativas e recuperação de presas
│           ├── mercado.py                # ativos, fontes, cotações, notícias, coletas, resumos e retenção
│           ├── repositorios.py           # persistência SQLite e agregações indexadas
│           └── migracoes/
│               ├── 0001_inicial.sql          # schema inicial STRICT da fase 1
│               ├── 0002_indice_duplicatas.sql # índice parcial de possíveis duplicatas
│               ├── 0003_orcamentos_investimento.sql # metas por categoria e flag de investimento
│               ├── 0004_resumo_diario.sql    # agregados diários para a análise por período
│               ├── 0005_mercado.sql      # ativos, fontes de notícias, cotações, notícias, coletas e resumos
│               ├── 0006_nome_dolar.sql   # acento no nome do ativo Dólar semeado pela 0005
│               └── 0007_contas.sql       # usuários, sessões, códigos e escopo por usuário (faz cópia .bak antes)
└── tests/                                # suíte automatizada (unitários, integração, fumaça e desempenho)
    ├── conftest.py
    ├── apoio/
    │   ├── apoio_acesso.py               # senhas rápidas de teste, admin e membros fictícios
    │   ├── banco_fase2.py                # banco "da Fase 2" gerado por código para testar a migração 0007
    │   ├── mercado_ficticio.py           # BCB, Yahoo e RSS inventados sobre httpx.MockTransport (nenhum acesso à rede)
    │   └── servidor_e2e.py               # só de teste: API + coleta com a rede fictícia para o E2E e as capturas
    ├── fixtures/mercado/                 # respostas fictícias gravadas dos coletores
    ├── fumaca/
    │   ├── test_ia_fumaca_local.py       # fumaça contra o modelo local real (-m ia_local)
    │   └── test_redator_fumaca_local.py  # fumaça do resumo do dia com o modelo local real
    ├── integracao/
    │   ├── test_privacidade.py           # garante zero descrição/valor/conta em logs e erros HTTP
    │   ├── test_privacidade_rede.py      # coleta completa interceptada: só hosts permitidos e só códigos
    │   ├── test_worker.py                # ciclo completo, sinais de parada e resiliência do worker
    │   ├── test_worker_coleta.py         # despacho por tipo, agendador e resumo do dia no worker
    │   ├── api/                          # contrato HTTP, sessão, isolamento entre pessoas, Tailscale, borda e site
    │   ├── aplicacao/                    # testes dos casos de uso integrados ao SQLite
    │   └── sqlite/                       # testes de migrações, concorrência da fila, HMAC e índices
    ├── lento/
    │   ├── test_desempenho_mercado.py    # /mercado p95 < 50 ms com 30 ativos x 5 anos de cotações
    │   ├── test_lento_analise.py         # /analise com 10.000 transações em 24 meses (desempenho)
    │   ├── test_lento_desempenho.py      # 1.000 importações < 2 s; /resumo p95 < 100 ms
    │   └── test_lento_meses.py           # /meses p95 < 100 ms com 10.000 transações em 24 meses
    └── unit/
        ├── test_agendador.py             # janelas 09:00/18:30 em dias úteis com relógio injetado
        ├── test_arquitetura_camadas.py   # garante isolamento hexagonal entre camadas
        ├── test_config.py                # validação das variáveis de ambiente
        ├── test_exportar_openapi.py      # determinismo do contrato OpenAPI exportado
        ├── test_servidor_e2e.py          # o servidor do E2E só roda com banco temporário no loopback
        ├── dominio/                      # dinheiro, entidades, métricas, mercado, resumo do dia e normalização
        ├── ia/                           # cliente OpenAI-compatível, redator e IA falsa
        ├── leitores/                     # OFX, CSV e perfis TOML
        ├── mercado/                      # coletores e rede segura (SSRF, XXE, limites) com a rede bloqueada
        └── seguranca/                    # Argon2id e geração de códigos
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
├── playwright.config.ts              # E2E contra a API real + dados fictícios (servidor de teste com rede de mercado simulada)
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
│   │   ├── acesso.ts                 # validação de login e senha idêntica ao backend, código e destino seguro do ?volta=
│   │   ├── mercado.ts                # só formata os inteiros (e4) do mercado: taxas, valores, base 100 e datas
│   │   ├── pessoas.ts                # ordem, rótulos e último acesso da tela Pessoas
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
│   │       ├── invalidacao.ts        # matriz declarativa de invalidação após mutações, fim de fila e fim de coleta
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
│       │   ├── sessao.ts             # guarda de sessão: 401 limpa o cache e leva a Entrar com ?volta=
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
│       │   ├── ChipsFiltro.tsx       # filtros ativos do Painel e destaque do Mercado, removíveis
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
│       │   ├── LinhasBase100.tsx     # comparativo em base 100 com linha de referência (CDI) e destaque por série
│       │   ├── Graficos.module.css
│       │   └── escala.ts             # cálculo de domínio e marcas de eixo sem duplicidade
│       ├── hooks/                    # adaptadores finos entre o núcleo e o TanStack Query
│       │   ├── index.ts
│       │   ├── acesso.ts             # estado da instalação, /eu, entrar, sair, convites aceitos e redefinição
│       │   ├── pessoas.ts            # convites e pessoas (só admin), códigos fora do cache
│       │   ├── consultas.ts          # hooks de leitura e detecção de fila_concluida
│       │   ├── mutacoes.ts           # hooks de escrita canceláveis com invalidação automática
│       │   └── invalidar.ts          # executor das regras de invalidação do núcleo
│       └── telas/                    # as áreas do aplicativo (carregadas sob demanda)
│           ├── acesso/               # Entrar, Primeiro acesso, Aceitar convite e Redefinir senha (fora da casca)
│           ├── conta/                # nome, troca de senha, sair e sair de todos os aparelhos
│           ├── pessoas/              # convites, papéis, desativar e código de redefinição (só admin)
│           ├── painel/               # Painel interativo: primeiros passos, cartões, evolução, gastos por categoria, metas e "O que mudou"
│           ├── transacoes/           # listagem paginada, filtros na URL, duplicatas e folha de correção
│           ├── mercado/              # indicadores, ativos, base 100, resumo do dia, manchetes, Atualizar agora e Editar lista
│           ├── importar/             # upload validado, resumo, progresso ao vivo da fila e desfazer
│           └── categorias/           # CRUD de categorias (com migração de transações) e gestão de regras
├── tests/                            # suíte Vitest + Testing Library + MSW + axe-core
│   ├── setup.ts
│   ├── estilo/                       # contraste WCAG AA, paleta e fontes locais
│   ├── nucleo/                       # testes puros (fronteira, dinheiro, datas, cliente, estado, domínio)
│   └── ui/                           # casca, componentes, gráficos, hooks, PWA, guarda de sessão e todas as telas
├── e2e/                              # testes ponta a ponta com Playwright (contas, fluxo completo, Painel e Mercado, com axe)
│   ├── apoio/                        # contas fictícias (primeiro admin, convites, login) e extratos fictícios, via API
│   ├── contas.spec.ts                # primeiro acesso, convite, isolamento entre pessoas, redefinição, desativação e axe
│   ├── fluxo-principal.spec.ts       # importar, corrigir, tema, PWA offline e privacidade
│   ├── mercado.spec.ts               # filtro cruzado, adicionar/remover ticker da Minha lista, Atualizar agora e axe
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
> - O **resumo do dia** da tela Mercado envia ao provedor só fatos públicos de mercado
>   (indicadores, variações dos ativos da lista e títulos de manchetes).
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

# 2. Worker (fila de classificação e coleta de mercado)
cd backend && .venv/Scripts/python -m assistente.worker

# 3. Vite em http://127.0.0.1:5173 (proxy /api -> 127.0.0.1:8000)
cd frontend && npm run dev
```

> Acesse sempre por `127.0.0.1` (não por IP da rede local): o middleware de segurança recusa
> cabeçalhos `Host`/`Origin` não autorizados. Para usar no celular, veja
> [Acesso pelo celular com Tailscale](#acesso-pelo-celular-com-tailscale).

---

## Acesso pelo celular com Tailscale

O app continua escutando **só em `127.0.0.1`**. Para abrir no celular, use o
[Tailscale](https://tailscale.com/): ele cria uma rede privada entre os **seus** aparelhos (a
*tailnet*) e o comando `tailscale serve` publica o app com HTTPS **só dentro dela**. Não é preciso
abrir portas no roteador, e o app não fica na internet.

> **Nunca use `tailscale funnel`** com este app: o *funnel* publica o endereço na internet aberta.
> Também não use `ASSISTENTE_HOST=0.0.0.0` como atalho: a API registra um aviso e aceita qualquer
> `Host`.

Nos passos abaixo, `<maquina>` é o nome do seu computador na tailnet e `<tailnet>` é o nome da sua
tailnet (algo como `tail1234`). Os dois aparecem no console do Tailscale.

1. **Instale o Tailscale no PC e no celular** e entre com a **mesma conta** nos dois (assim eles
   ficam na mesma tailnet).
2. **No console de administração do Tailscale** (navegador), na página **DNS**, ative o
   **MagicDNS** e os **HTTPS Certificates**. Sem isso, o endereço `.ts.net` não tem HTTPS.
3. **Crie a conta de quem administra no próprio PC**, em `http://127.0.0.1:8000`, se ainda não
   criou. O primeiro acesso não funciona pelo celular (de propósito).
4. **No PC, publique o app na tailnet** (Tailscale 1.52 ou mais novo, em qualquer terminal; com
   `--bg` o Tailscale guarda a configuração, que continua valendo depois de reiniciar o PC):

   ```sh
   tailscale serve --bg 8000
   ```

   A saída mostra o endereço, no formato `https://<maquina>.<tailnet>.ts.net/`, apontando para
   `http://127.0.0.1:8000`. Para conferir depois: `tailscale serve status`. Para desfazer:
   `tailscale serve reset`.
5. **Autorize esse endereço na API** e reinicie a API (o *worker* não precisa):

   ```powershell
   # PowerShell (em backend/), junto com as outras variáveis
   $env:ASSISTENTE_HOSTS_EXTRAS = "<maquina>.<tailnet>.ts.net"
   .\.venv\Scripts\python -m assistente.api
   ```

   ```bash
   # Git Bash, Linux ou macOS (em backend/)
   export ASSISTENTE_HOSTS_EXTRAS="<maquina>.<tailnet>.ts.net"
   ```

   No `rodar_real.bat`, descomente a linha `ASSISTENTE_HOSTS_EXTRAS` (o modelo em
   `backend/scripts/modelo_execucao_real.bat.txt` já traz o exemplo) e troque pelo seu endereço.
   Só esse nome é aceito: qualquer outro `Host`, mesmo outro `.ts.net`, continua recusado.
6. **No celular**, com o Tailscale ligado, abra `https://<maquina>.<tailnet>.ts.net`, entre com o
   seu usuário e senha e instale o PWA (Android/Chrome: menu ⋮ → *Instalar app*; iPhone/Safari:
   Compartilhar → *Adicionar à Tela de Início*).

Bom saber:

- Pelo endereço `.ts.net` o cookie de sessão sai com `Secure` (só trafega em HTTPS), e escritas
  só são aceitas com `Origin` desse mesmo endereço.
- O PWA instalado pelo endereço `.ts.net` e o instalado em `127.0.0.1` são aplicativos separados
  para o navegador: cada um tem a própria sessão (entre nos dois).
- O PC precisa estar ligado, com a API rodando e o Tailscale conectado. Se o celular sair da
  tailnet, o endereço simplesmente não abre.
- O comportamento que o app espera do `tailscale serve` (conexão vinda de `127.0.0.1`, `Host`
  `.ts.net`, cabeçalhos `X-Forwarded-*`) é coberto pelo teste
  `backend/tests/integracao/api/test_api_tailscale.py`, que também garante que nenhum outro host é
  aceito.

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
  da família) gravam antes uma cópia ao lado dele, `<banco>.antes-0007.bak`. A cópia nunca vai
  para o Git.
- **Para voltar atrás:** pare a API e o *worker*, guarde o banco atual em outro lugar, renomeie a
  cópia `.bak` para o nome do banco (apague os arquivos `-wal` e `-shm` ao lado, se existirem) e
  use a versão anterior do app.
- **Vindo de uma versão sem contas:** depois da `0007`, abra `http://127.0.0.1:8000` no próprio PC
  e crie a conta de quem administra. Todos os registros que já existiam ficam nessa conta.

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
| `ASSISTENTE_HOST` | `127.0.0.1` | Interface de rede da API. Mantenha `127.0.0.1`; para o celular, use o Tailscale. `0.0.0.0` aceita qualquer `Host` e gera um aviso na inicialização. |
| `ASSISTENTE_HOSTS_EXTRAS` | *(vazio)* | Nomes extras aceitos no `Host` e no `Origin`, separados por vírgula (ex.: `<maquina>.<tailnet>.ts.net`). Só nomes DNS: sem IP, curinga, porta ou esquema; um valor inválido impede a API de iniciar. Nome `.ts.net` recebe o cookie com `Secure`. |
| `ASSISTENTE_PORTA` | `8000` | Porta TCP onde a API (e o site em produção) escutam. |
| `ASSISTENTE_SEGREDO` | *(opcional)* | Segredo HMAC para mascaramento de contas; se omitido, um é gerado automaticamente ao lado do banco. |
| `ASSISTENTE_ARGON2_TEMPO` | `5` | Custo de tempo do Argon2id (`2..10`). Meça com `backend/scripts/calibrar_argon2.py` (meta de 250 a 750 ms por senha); hashes antigos são regravados no próximo login. |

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

Ao fim da Fase 3a (contas da família), a suíte tem **1.650 testes no backend** (mais 5 de
desempenho, fora os de fumaça com a IA real), **857 no frontend** (Vitest) e **21 cenários ponta a
ponta** (Playwright, com axe nos três temas), entre eles a jornada completa de contas: primeiro
acesso, convite aceito em outro navegador, isolamento entre duas pessoas, redefinição de senha e
desativação. Nenhum deles acessa a internet: o E2E e as capturas sobem a API com um servidor de
teste (`backend/tests/apoio/servidor_e2e.py`) cuja coleta de mercado usa uma rede simulada, e que
se recusa a rodar fora de um banco na pasta temporária. As contas dos testes são fictícias e são
criadas pela própria API (o primeiro acesso, pelo *loopback*, como no seu PC).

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
  `Content-Security-Policy` estrita (`default-src 'self'; frame-ancestors 'none'`). O acesso pelo
  celular passa pelo `tailscale serve` (HTTPS só dentro da sua tailnet), com os nomes aceitos
  listados um a um em `ASSISTENTE_HOSTS_EXTRAS`.
- **Contas e sessões:** toda rota da API exige sessão, exceto as de entrar, primeiro acesso,
  aceitar convite e redefinir senha (negar por padrão, travado por teste). Senhas em **Argon2id**;
  tokens de sessão e códigos de convite e de redefinição são aleatórios (`secrets`) e o banco
  guarda só o `sha256`. Cookie `HttpOnly` e `SameSite=Strict` (e `Secure` no endereço `.ts.net`),
  escrita com sessão só com `Origin` permitido, limite de tentativas antes de qualquer cálculo de
  senha e mensagens de erro que não revelam se o usuário existe.
- **Isolamento entre pessoas:** cada consulta ao banco é filtrada pelo usuário da sessão, inclusive
  no *worker*; testes de API e um E2E com duas pessoas conferem que uma não alcança nada da outra.
- **Zero vazamento em erros e logs:** respostas de erro seguem **RFC 7807** sem incluir o valor
  rejeitado; exceções de CSV informam apenas linha e coluna; logs registram somente método,
  rota-template, status HTTP e duração.
- **Proteção de contas e uploads:** números completos de conta nunca são gravados (identificação via
  `HMAC-SHA256` com segredo local e exibição apenas dos 4 últimos dígitos); nomes de arquivos de
  upload são descartados; leitores bloqueiam entidades XML externas (`defusedxml`) e *ReDoS*.
- **Navegador limpo:** `localStorage` aceita apenas preferências visuais em lista branca; o *service
  worker* aplica `NetworkOnly` em `/api/*` para que nenhum dado financeiro fique em `Cache Storage`;
  fontes são servidas localmente sem chamadas a CDNs ou terceiros.
- **Coleta de mercado restrita:** roda só no *worker* e acessa apenas `api.bcb.gov.br`,
  `query1.finance.yahoo.com` e os feeds que você cadastrou, levando apenas códigos de séries e de
  ativos (sem cookies, User-Agent genérico). Feeds só por `https` e para IPs públicos, com
  redirecionamentos revalidados, limite de 2 MB e 10 s. Um teste de integração intercepta uma
  coleta completa e garante que nenhum dado seu aparece nas requisições nem no prompt da IA.
- **Trava contra commits acidentais:** `.gitignore` e `verificar_arquivos_sensiveis.py` (hook de
  `pre-commit`, coberto por testes) bloqueiam `dados/`, bancos `.db`/WAL, extratos e planilhas
  (`.ofx`, `.qfx`, `.csv`, `.tsv`, `.xls`, `.xlsx`, `.ods`, `.pdf`), `.env`, chaves e arquivos
  `*.segredo`. A única exceção são os extratos fictícios de `backend/exemplos/`.

---

## Roadmap

1. **Fase 1 — Finanças:** importação OFX/CSV, regras, fila resiliente, IA plugável
   (local ou nuvem), métricas mensais, evolução com lacunas, **Painel interativo** (filtro cruzado,
   calendário de períodos, metas por categoria, Total investido e destaques "O que mudou") com
   boas-vindas guiadas e aplicativo web/PWA completo.
2. **Fase 2 — Mercado e notícias:** indicadores do Banco Central, lista de ativos
   editável com comparativo em base 100 contra o CDI, manchetes por RSS e resumo do dia com
   números conferidos pelo código, com coleta agendada no *worker*.
3. **Fase 3a — Contas da família ✅ (versão atual):** login e senha por pessoa, convites,
   papéis, redefinição de senha, isolamento total dos registros de cada pessoa, lista da casa e
   lista pessoal no Mercado e acesso pelo celular via Tailscale.
4. **Fase 3b — Vínculo de contas:** pessoas da casa vinculam as próprias contas, com
   consentimento, para ter uma visão conjunta das finanças.
5. **Fase 4 — Assistente conversacional:** perguntas em linguagem natural sobre os seus gastos
   respondidas pela IA ancorada nas funções determinísticas do domínio.
6. **Fase 5 — Pesquisa e comparação de preços:** apoio inteligente a compras recorrentes.
7. **Fase 6 — Servidor doméstico 24 h:** o app rodando num aparelho sempre ligado da casa, com
   alertas proativos antes de fechar o mês no vermelho.
8. **Fase 7 — Mensagens e resumos matinais:** envio automático de resumos diários no celular.

## Licença

Distribuído sob a **Licença MIT**: você pode usar, copiar, modificar e redistribuir o código,
inclusive para fins comerciais, desde que mantenha o aviso de copyright e a licença. O software é
fornecido "como está", sem garantias. Veja o texto completo em [`LICENSE`](LICENSE).
