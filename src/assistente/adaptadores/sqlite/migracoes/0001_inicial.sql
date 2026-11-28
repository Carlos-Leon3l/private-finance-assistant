-- 0001_inicial: schema inicial da fase 1 (spec fase-1-financas, secao 6).
-- Banco novo: sem expand-and-contract. NUNCA editar depois de aplicada; criar 0002_*.sql.
-- Instantes em texto UTC de largura fixa (AAAA-MM-DDTHH:MM:SS.ffffffZ), datas em AAAA-MM-DD.
-- Dinheiro sempre INTEGER em centavos.

CREATE TABLE IF NOT EXISTS schema_versao (
    versao      INTEGER PRIMARY KEY,
    aplicada_em TEXT    NOT NULL
) STRICT;

-- Marcadores de seeds ja aplicados (o seed de categorias roda uma unica vez).
CREATE TABLE seed_aplicado (
    nome        TEXT PRIMARY KEY,
    aplicado_em TEXT NOT NULL
) STRICT;

-- chave = HMAC-SHA256(segredo_local, banco|numero_completo); o numero completo nunca e gravado.
CREATE TABLE contas (
    id               INTEGER PRIMARY KEY,
    chave            TEXT    NOT NULL UNIQUE,
    banco            TEXT    NOT NULL,
    numero_mascarado TEXT,
    apelido          TEXT    COLLATE NOCASE UNIQUE,
    criada_em        TEXT    NOT NULL
) STRICT;

-- Sem nome do arquivo (RNF-05).
CREATE TABLE importacoes (
    id                      INTEGER PRIMARY KEY,
    conta_id                INTEGER NOT NULL REFERENCES contas (id),
    formato                 TEXT    NOT NULL CHECK (formato IN ('ofx', 'csv')),
    hash_arquivo            TEXT    NOT NULL UNIQUE,
    total                   INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
    novas                   INTEGER NOT NULL DEFAULT 0 CHECK (novas >= 0),
    duplicadas              INTEGER NOT NULL DEFAULT 0 CHECK (duplicadas >= 0),
    possiveis_duplicatas    INTEGER NOT NULL DEFAULT 0 CHECK (possiveis_duplicatas >= 0),
    classificadas_por_regra INTEGER NOT NULL DEFAULT 0 CHECK (classificadas_por_regra >= 0),
    enfileiradas            INTEGER NOT NULL DEFAULT 0 CHECK (enfileiradas >= 0),
    criada_em               TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_importacoes_conta ON importacoes (conta_id);

CREATE TABLE categorias (
    id               INTEGER PRIMARY KEY,
    nome             TEXT    NOT NULL CHECK (length(trim(nome)) > 0),
    nome_normalizado TEXT    NOT NULL UNIQUE,
    tipo             TEXT    NOT NULL CHECK (tipo IN ('saida', 'entrada', 'neutra')),
    padrao           INTEGER NOT NULL DEFAULT 0 CHECK (padrao IN (0, 1)),
    ativa            INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    protegida        INTEGER NOT NULL DEFAULT 0 CHECK (protegida IN (0, 1))
) STRICT;

CREATE TABLE transacoes (
    id                    INTEGER PRIMARY KEY,
    conta_id              INTEGER NOT NULL REFERENCES contas (id),
    importacao_id         INTEGER NOT NULL REFERENCES importacoes (id),
    formato               TEXT    NOT NULL CHECK (formato IN ('ofx', 'csv')),
    data                  TEXT    NOT NULL CHECK (length(data) = 10),
    descricao             TEXT    NOT NULL,
    descricao_hash        TEXT    NOT NULL,
    descricao_regra       TEXT    NOT NULL,
    valor_centavos        INTEGER NOT NULL,
    fitid                 TEXT,
    hash_unico            TEXT    NOT NULL UNIQUE,
    categoria_id          INTEGER REFERENCES categorias (id),
    origem_categoria      TEXT    CHECK (origem_categoria IN ('regra', 'ia', 'usuario')),
    estado                TEXT    NOT NULL DEFAULT 'sem_categoria'
                          CHECK (estado IN ('sem_categoria', 'na_fila', 'classificada',
                                            'pendente_revisao')),
    confianca             REAL    CHECK (confianca BETWEEN 0 AND 1),
    sugestao_categoria_id INTEGER REFERENCES categorias (id) ON DELETE SET NULL,
    possivel_duplicata    INTEGER NOT NULL DEFAULT 0 CHECK (possivel_duplicata IN (0, 1)),
    criada_em             TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_transacoes_data ON transacoes (data);
CREATE INDEX idx_transacoes_categoria ON transacoes (categoria_id);
CREATE INDEX idx_transacoes_conta_data_valor ON transacoes (conta_id, data, valor_centavos);
CREATE INDEX idx_transacoes_estado ON transacoes (estado);
CREATE INDEX idx_transacoes_importacao ON transacoes (importacao_id);
CREATE INDEX idx_transacoes_sugestao ON transacoes (sugestao_categoria_id);

-- Toda importacao que conteve a transacao (extratos sobrepostos, RF-10).
CREATE TABLE importacao_transacoes (
    importacao_id INTEGER NOT NULL REFERENCES importacoes (id) ON DELETE CASCADE,
    transacao_id  INTEGER NOT NULL REFERENCES transacoes (id) ON DELETE CASCADE,
    PRIMARY KEY (importacao_id, transacao_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_importacao_transacoes_transacao ON importacao_transacoes (transacao_id);

CREATE TABLE saldos_informados (
    id             INTEGER PRIMARY KEY,
    conta_id       INTEGER NOT NULL REFERENCES contas (id),
    importacao_id  INTEGER NOT NULL REFERENCES importacoes (id) ON DELETE CASCADE,
    data           TEXT    NOT NULL CHECK (length(data) = 10),
    valor_centavos INTEGER NOT NULL
) STRICT;

CREATE INDEX idx_saldos_conta_data ON saldos_informados (conta_id, data);
CREATE INDEX idx_saldos_importacao ON saldos_informados (importacao_id);

CREATE TABLE regras (
    id            INTEGER PRIMARY KEY,
    padrao        TEXT    NOT NULL CHECK (length(padrao) > 0),
    sinal         TEXT    NOT NULL CHECK (sinal IN ('debito', 'credito')),
    categoria_id  INTEGER NOT NULL REFERENCES categorias (id) ON DELETE CASCADE,
    ativa         INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    criada_em     TEXT    NOT NULL,
    atualizada_em TEXT    NOT NULL,
    UNIQUE (padrao, sinal)
) STRICT;

CREATE INDEX idx_regras_categoria ON regras (categoria_id);

-- erro: so codigo sanitizado ([a-z0-9_:]+, ate 40 caracteres), nunca texto livre (RNF-01).
CREATE TABLE tarefas (
    id                   INTEGER PRIMARY KEY,
    tipo                 TEXT    NOT NULL,
    status               TEXT    NOT NULL DEFAULT 'pendente'
                         CHECK (status IN ('pendente', 'processando', 'concluida', 'falhou')),
    tentativas           INTEGER NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
    max_tentativas       INTEGER NOT NULL DEFAULT 3 CHECK (max_tentativas >= 1),
    proxima_tentativa_em TEXT    NOT NULL,
    reivindicada_em      TEXT,
    falhas_json_invalido INTEGER NOT NULL DEFAULT 0 CHECK (falhas_json_invalido >= 0),
    erro                 TEXT    CHECK (erro IS NULL OR (length(erro) BETWEEN 1 AND 40
                                                         AND erro NOT GLOB '*[^a-z0-9_:]*')),
    criada_em            TEXT    NOT NULL,
    atualizada_em        TEXT    NOT NULL
) STRICT;

CREATE INDEX idx_tarefas_status_proxima ON tarefas (status, proxima_tentativa_em);

CREATE TABLE tarefa_itens (
    tarefa_id    INTEGER NOT NULL REFERENCES tarefas (id) ON DELETE CASCADE,
    transacao_id INTEGER NOT NULL REFERENCES transacoes (id) ON DELETE CASCADE,
    PRIMARY KEY (tarefa_id, transacao_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_tarefa_itens_transacao ON tarefa_itens (transacao_id);
