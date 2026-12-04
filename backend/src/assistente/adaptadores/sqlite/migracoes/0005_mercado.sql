-- 0005_mercado: base de mercado e noticias (Fase 2, RF-02). Expand-only: so cria tabelas
-- e indices novos (todas STRICT); nao altera nem remove nada existente e nenhum codigo
-- anterior depende delas.
--
-- Escalas: `valor_e4` = valor x 10^4 e taxas em 10^-4 p.p. (inteiros, nunca REAL).
-- Instantes em texto UTC de largura fixa (`formatar_instante`); datas em `YYYY-MM-DD`.
-- Codigos de erro seguem a mesma regra de `tarefas.erro`: [a-z0-9_:], 1..40.
--
-- Rollback (manual; perde os dados de mercado, nao toca nas financas):
--   DROP INDEX IF EXISTS idx_tarefas_coletar_mercado_ativa;
--   DROP TABLE IF EXISTS briefings;
--   DROP TABLE IF EXISTS coletas;
--   DROP TABLE IF EXISTS noticias;
--   DROP TABLE IF EXISTS fontes_noticias;
--   DROP TABLE IF EXISTS cotacoes;
--   DROP TABLE IF EXISTS ativos_acompanhados;
--   DELETE FROM schema_versao WHERE versao = 5;

-- Lista editavel de ativos (tickers do Yahoo). Indicadores do BCB sao fixos no codigo.
CREATE TABLE ativos_acompanhados (
    id       INTEGER PRIMARY KEY,
    codigo   TEXT    NOT NULL UNIQUE
                     CHECK (length(codigo) BETWEEN 1 AND 15
                            AND codigo NOT GLOB '*[^A-Z0-9.^=-]*'),
    nome     TEXT    NOT NULL CHECK (length(nome) BETWEEN 1 AND 80),
    tipo     TEXT    NOT NULL
                     CHECK (tipo IN ('indice', 'acao', 'fii', 'etf', 'moeda', 'commodity')),
    ordem    INTEGER NOT NULL DEFAULT 0,
    ativo    INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    situacao TEXT    NOT NULL DEFAULT 'ok'
                     CHECK (situacao IN ('ok', 'indisponivel', 'nao_encontrado'))
) STRICT;

INSERT INTO ativos_acompanhados (codigo, nome, tipo, ordem) VALUES
    ('^BVSP', 'Ibovespa', 'indice', 1),
    ('USDBRL=X', 'Dolar', 'moeda', 2),
    ('^GSPC', 'S&P 500', 'indice', 3);

-- Feeds RSS/Atom escolhidos pelo usuario (comeca vazia). So https.
CREATE TABLE fontes_noticias (
    id    INTEGER PRIMARY KEY,
    nome  TEXT    NOT NULL CHECK (length(nome) BETWEEN 1 AND 80),
    url   TEXT    NOT NULL UNIQUE
                  CHECK (length(url) BETWEEN 9 AND 500 AND url GLOB 'https://?*'),
    ativa INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1))
) STRICT;

-- Series diarias/mensais: `bcb:<sgs>` (taxas) e `yahoo:<ticker>` (precos).
CREATE TABLE cotacoes (
    serie    TEXT    NOT NULL CHECK (length(serie) BETWEEN 3 AND 40),
    data     TEXT    NOT NULL CHECK (length(data) = 10),
    valor_e4 INTEGER NOT NULL,
    PRIMARY KEY (serie, data)
) STRICT, WITHOUT ROWID;

-- Cotacoes antigas saem pela retencao (5 anos): indice por data.
CREATE INDEX idx_cotacoes_data ON cotacoes (data);

CREATE TABLE noticias (
    id               INTEGER PRIMARY KEY,
    fonte_id         INTEGER NOT NULL REFERENCES fontes_noticias (id) ON DELETE CASCADE,
    titulo           TEXT    NOT NULL CHECK (length(titulo) BETWEEN 1 AND 300),
    link             TEXT    NOT NULL CHECK (length(link) BETWEEN 1 AND 500),
    link_normalizado TEXT    NOT NULL CHECK (length(link_normalizado) BETWEEN 1 AND 500),
    publicada_em     TEXT    NOT NULL,
    coletada_em      TEXT    NOT NULL,
    UNIQUE (fonte_id, link_normalizado)
) STRICT;

CREATE INDEX idx_noticias_publicada ON noticias (publicada_em);

-- Ultima tentativa/sucesso por fonte (`bcb:432`, `yahoo:^BVSP`, `rss:3`, ...).
CREATE TABLE coletas (
    fonte               TEXT NOT NULL PRIMARY KEY CHECK (length(fonte) BETWEEN 3 AND 40),
    ultima_tentativa_em TEXT NOT NULL,
    ultimo_sucesso_em   TEXT,
    erro                TEXT CHECK (erro IS NULL OR (length(erro) BETWEEN 1 AND 40
                                                    AND erro NOT GLOB '*[^a-z0-9_:]*'))
) STRICT, WITHOUT ROWID;

-- Resumo do dia; `fatos_json` guarda os fatos usados (auditoria e Fase 3).
CREATE TABLE briefings (
    id         INTEGER PRIMARY KEY,
    gerado_em  TEXT    NOT NULL,
    origem     TEXT    NOT NULL CHECK (origem IN ('ia', 'deterministico')),
    texto      TEXT    NOT NULL CHECK (length(texto) BETWEEN 1 AND 4000),
    fatos_json TEXT    NOT NULL CHECK (json_valid(fatos_json))
) STRICT;

CREATE INDEX idx_briefings_gerado ON briefings (gerado_em);

-- No maximo UMA coleta de mercado pendente ou processando (agendador + botao juntos).
CREATE UNIQUE INDEX idx_tarefas_coletar_mercado_ativa ON tarefas (tipo)
    WHERE tipo = 'coletar_mercado' AND status IN ('pendente', 'processando');
