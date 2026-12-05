-- requer: copia_de_seguranca
-- requer: fk_desligadas
--
-- 0007_contas: usuarios, sessoes, codigos de acesso e escopo `usuario_id` (Fase 3a, RF-01).
--
-- Expand-and-contract numa so migracao: o SQLite nao remove `UNIQUE` declarado na coluna
-- com ALTER, entao as tabelas com unicidade global sao RECONSTRUIDAS (CREATE nova ->
-- INSERT ... SELECT com `usuario_id = 1` -> DROP -> RENAME). Tudo o que ja existe passa a
-- ser do usuario 1, criado aqui como admin `pendente` (sem senha; o primeiro acesso o ativa).
--
-- Cabecalhos lidos pelo executor (`conexao.aplicar_migracoes`, RF-02):
--   copia_de_seguranca: grava `<db>.antes-0007.bak` (API de backup) ANTES de aplicar;
--   fk_desligadas: `PRAGMA foreign_keys = OFF` fora da transacao (DROP TABLE nao dispara
--   cascatas), `PRAGMA foreign_key_check` antes do COMMIT e `ON` de novo no fim.
--
-- Rollback (RNF-03): parar a API e o worker e restaurar a copia:
--   copy <db>.antes-0007.bak <db>   (e apagar <db>-wal e <db>-shm, se existirem)
-- O codigo da Fase 2 recusa abrir um banco na versao 7 (banco mais novo que o codigo).

-- ---------------------------------------------------------------- usuarios e acesso

-- Instantes no formato de `formatar_instante` (UTC, 6 casas: largura fixa).
CREATE TABLE usuarios (
    id            INTEGER PRIMARY KEY,
    login         TEXT    NOT NULL UNIQUE COLLATE NOCASE
                          CHECK (length(login) BETWEEN 3 AND 32
                                 AND login NOT GLOB '*[^a-z0-9._-]*'),
    nome          TEXT    CHECK (nome IS NULL OR length(nome) BETWEEN 1 AND 60),
    papel         TEXT    NOT NULL CHECK (papel IN ('admin', 'membro')),
    estado        TEXT    NOT NULL CHECK (estado IN ('pendente', 'ativo', 'desativado')),
    senha_hash    TEXT,
    criado_em     TEXT    NOT NULL,
    atualizado_em TEXT    NOT NULL,
    CHECK ((estado = 'pendente') = (senha_hash IS NULL))
) STRICT;

-- Dono provisorio de tudo o que ja existe (e de um banco novo).
INSERT INTO usuarios (id, login, nome, papel, estado, senha_hash, criado_em, atualizado_em)
VALUES (1, 'admin', NULL, 'admin', 'pendente', NULL,
        strftime('%Y-%m-%dT%H:%M:%f000Z', 'now'), strftime('%Y-%m-%dT%H:%M:%f000Z', 'now'));

-- Sempre existe pelo menos um admin utilizavel (pendente ou ativo).
CREATE TRIGGER trg_usuarios_ultimo_admin_update
BEFORE UPDATE OF papel, estado ON usuarios
WHEN OLD.papel = 'admin' AND OLD.estado IN ('pendente', 'ativo')
     AND NOT (NEW.papel = 'admin' AND NEW.estado IN ('pendente', 'ativo'))
     AND NOT EXISTS (SELECT 1 FROM usuarios
                      WHERE id <> OLD.id AND papel = 'admin'
                        AND estado IN ('pendente', 'ativo'))
BEGIN
    SELECT RAISE(ABORT, 'ultimo_admin');
END;

CREATE TRIGGER trg_usuarios_ultimo_admin_delete
BEFORE DELETE ON usuarios
WHEN OLD.papel = 'admin' AND OLD.estado IN ('pendente', 'ativo')
     AND NOT EXISTS (SELECT 1 FROM usuarios
                      WHERE id <> OLD.id AND papel = 'admin'
                        AND estado IN ('pendente', 'ativo'))
BEGIN
    SELECT RAISE(ABORT, 'ultimo_admin');
END;

-- O banco guarda so o sha256 (hex) do token do cookie, nunca o token.
CREATE TABLE sessoes (
    token_hash    TEXT    PRIMARY KEY CHECK (length(token_hash) = 64),
    usuario_id    INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    criada_em     TEXT    NOT NULL,
    ultimo_uso_em TEXT    NOT NULL
) STRICT, WITHOUT ROWID;

CREATE INDEX idx_sessoes_usuario ON sessoes (usuario_id);

-- Convites (sem alvo) e redefinicoes de senha (com alvo); so o sha256 do codigo.
CREATE TABLE codigos_acesso (
    id              INTEGER PRIMARY KEY,
    tipo            TEXT    NOT NULL CHECK (tipo IN ('convite', 'redefinicao')),
    codigo_hash     TEXT    NOT NULL UNIQUE CHECK (length(codigo_hash) = 64),
    usuario_alvo_id INTEGER REFERENCES usuarios (id) ON DELETE CASCADE,
    criado_por      INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    expira_em       TEXT    NOT NULL,
    usado_em        TEXT,
    revogado_em     TEXT,
    criado_em       TEXT    NOT NULL,
    CHECK ((tipo = 'redefinicao') = (usuario_alvo_id IS NOT NULL))
) STRICT;

CREATE INDEX idx_codigos_acesso_alvo ON codigos_acesso (usuario_alvo_id);
CREATE INDEX idx_codigos_acesso_criado_por ON codigos_acesso (criado_por);

-- O seed de categorias passa a ser por usuario: o marcador global vira o do usuario 1.
UPDATE seed_aplicado SET nome = 'categorias_padrao_v1:1' WHERE nome = 'categorias_padrao_v1';

-- ------------------------------------------------------------------------- contas

CREATE TABLE contas_nova (
    id               INTEGER PRIMARY KEY,
    usuario_id       INTEGER NOT NULL REFERENCES usuarios (id),
    chave            TEXT    NOT NULL,
    banco            TEXT    NOT NULL,
    numero_mascarado TEXT,
    apelido          TEXT    COLLATE NOCASE,
    criada_em        TEXT    NOT NULL,
    UNIQUE (usuario_id, chave),
    UNIQUE (usuario_id, apelido),
    UNIQUE (usuario_id, id)
) STRICT;

INSERT INTO contas_nova (id, usuario_id, chave, banco, numero_mascarado, apelido, criada_em)
SELECT id, 1, chave, banco, numero_mascarado, apelido, criada_em FROM contas;

DROP TABLE contas;
ALTER TABLE contas_nova RENAME TO contas;

-- -------------------------------------------------------------------- importacoes

CREATE TABLE importacoes_nova (
    id                      INTEGER PRIMARY KEY,
    usuario_id              INTEGER NOT NULL REFERENCES usuarios (id),
    conta_id                INTEGER NOT NULL,
    formato                 TEXT    NOT NULL CHECK (formato IN ('ofx', 'csv')),
    hash_arquivo            TEXT    NOT NULL,
    total                   INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0),
    novas                   INTEGER NOT NULL DEFAULT 0 CHECK (novas >= 0),
    duplicadas              INTEGER NOT NULL DEFAULT 0 CHECK (duplicadas >= 0),
    possiveis_duplicatas    INTEGER NOT NULL DEFAULT 0 CHECK (possiveis_duplicatas >= 0),
    classificadas_por_regra INTEGER NOT NULL DEFAULT 0 CHECK (classificadas_por_regra >= 0),
    enfileiradas            INTEGER NOT NULL DEFAULT 0 CHECK (enfileiradas >= 0),
    criada_em               TEXT    NOT NULL,
    UNIQUE (usuario_id, hash_arquivo),
    UNIQUE (usuario_id, id),
    FOREIGN KEY (usuario_id, conta_id) REFERENCES contas (usuario_id, id)
) STRICT;

INSERT INTO importacoes_nova (id, usuario_id, conta_id, formato, hash_arquivo, total, novas,
                              duplicadas, possiveis_duplicatas, classificadas_por_regra,
                              enfileiradas, criada_em)
SELECT id, 1, conta_id, formato, hash_arquivo, total, novas, duplicadas, possiveis_duplicatas,
       classificadas_por_regra, enfileiradas, criada_em
FROM importacoes;

DROP TABLE importacoes;
ALTER TABLE importacoes_nova RENAME TO importacoes;

CREATE INDEX idx_importacoes_conta ON importacoes (usuario_id, conta_id);

-- --------------------------------------------------------------------- categorias

CREATE TABLE categorias_nova (
    id               INTEGER PRIMARY KEY,
    usuario_id       INTEGER NOT NULL REFERENCES usuarios (id),
    nome             TEXT    NOT NULL CHECK (length(trim(nome)) > 0),
    nome_normalizado TEXT    NOT NULL,
    tipo             TEXT    NOT NULL CHECK (tipo IN ('saida', 'entrada', 'neutra')),
    padrao           INTEGER NOT NULL DEFAULT 0 CHECK (padrao IN (0, 1)),
    ativa            INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    protegida        INTEGER NOT NULL DEFAULT 0 CHECK (protegida IN (0, 1)),
    investimento     INTEGER NOT NULL DEFAULT 0 CHECK (investimento IN (0, 1)),
    UNIQUE (usuario_id, nome_normalizado),
    UNIQUE (usuario_id, id)
) STRICT;

INSERT INTO categorias_nova (id, usuario_id, nome, nome_normalizado, tipo, padrao, ativa,
                             protegida, investimento)
SELECT id, 1, nome, nome_normalizado, tipo, padrao, ativa, protegida, investimento
FROM categorias;

DROP TABLE categorias;
ALTER TABLE categorias_nova RENAME TO categorias;

-- --------------------------------------------------------------------- transacoes
-- `hash_unico` continua UNICO global: a formula ja inclui `conta_id` (que e do usuario).
-- `sugestao_categoria_id` fica com FK simples (ON DELETE SET NULL anularia `usuario_id` numa
-- FK composta); o gatilho abaixo garante que a sugestao e do mesmo usuario.

CREATE TABLE transacoes_nova (
    id                    INTEGER PRIMARY KEY,
    usuario_id            INTEGER NOT NULL REFERENCES usuarios (id),
    conta_id              INTEGER NOT NULL,
    importacao_id         INTEGER NOT NULL,
    formato               TEXT    NOT NULL CHECK (formato IN ('ofx', 'csv')),
    data                  TEXT    NOT NULL CHECK (length(data) = 10),
    descricao             TEXT    NOT NULL,
    descricao_hash        TEXT    NOT NULL,
    descricao_regra       TEXT    NOT NULL,
    valor_centavos        INTEGER NOT NULL,
    fitid                 TEXT,
    hash_unico            TEXT    NOT NULL UNIQUE,
    categoria_id          INTEGER,
    origem_categoria      TEXT    CHECK (origem_categoria IN ('regra', 'ia', 'usuario')),
    estado                TEXT    NOT NULL DEFAULT 'sem_categoria'
                          CHECK (estado IN ('sem_categoria', 'na_fila', 'classificada',
                                            'pendente_revisao')),
    confianca             REAL    CHECK (confianca BETWEEN 0 AND 1),
    sugestao_categoria_id INTEGER REFERENCES categorias (id) ON DELETE SET NULL,
    possivel_duplicata    INTEGER NOT NULL DEFAULT 0 CHECK (possivel_duplicata IN (0, 1)),
    criada_em             TEXT    NOT NULL,
    FOREIGN KEY (usuario_id, conta_id) REFERENCES contas (usuario_id, id),
    FOREIGN KEY (usuario_id, importacao_id) REFERENCES importacoes (usuario_id, id),
    FOREIGN KEY (usuario_id, categoria_id) REFERENCES categorias (usuario_id, id)
) STRICT;

INSERT INTO transacoes_nova (id, usuario_id, conta_id, importacao_id, formato, data, descricao,
                             descricao_hash, descricao_regra, valor_centavos, fitid, hash_unico,
                             categoria_id, origem_categoria, estado, confianca,
                             sugestao_categoria_id, possivel_duplicata, criada_em)
SELECT id, 1, conta_id, importacao_id, formato, data, descricao, descricao_hash, descricao_regra,
       valor_centavos, fitid, hash_unico, categoria_id, origem_categoria, estado, confianca,
       sugestao_categoria_id, possivel_duplicata, criada_em
FROM transacoes;

-- Some junto: os 3 gatilhos de `resumo_diario` (0004), recriados mais abaixo.
DROP TABLE transacoes;
ALTER TABLE transacoes_nova RENAME TO transacoes;

-- Indices de 0001/0002/0004, com `usuario_id` na frente onde a consulta filtra por ele.
CREATE INDEX idx_transacoes_data ON transacoes (usuario_id, data);
CREATE INDEX idx_transacoes_categoria ON transacoes (usuario_id, categoria_id);
CREATE INDEX idx_transacoes_conta_data_valor ON transacoes (conta_id, data, valor_centavos);
CREATE INDEX idx_transacoes_estado ON transacoes (usuario_id, estado);
CREATE INDEX idx_transacoes_importacao ON transacoes (importacao_id);
CREATE INDEX idx_transacoes_sugestao ON transacoes (sugestao_categoria_id);
CREATE INDEX idx_transacoes_possivel_duplicata ON transacoes (usuario_id, data)
    WHERE possivel_duplicata = 1;
CREATE INDEX idx_transacoes_saida_valor ON transacoes (usuario_id, valor_centavos, data)
    WHERE valor_centavos < 0;
CREATE INDEX idx_transacoes_saida_data_descricao ON transacoes (usuario_id, data, descricao_hash)
    WHERE valor_centavos < 0;

CREATE TRIGGER trg_transacoes_sugestao_insert
BEFORE INSERT ON transacoes
WHEN NEW.sugestao_categoria_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM categorias
                      WHERE id = NEW.sugestao_categoria_id AND usuario_id = NEW.usuario_id)
BEGIN
    SELECT RAISE(ABORT, 'sugestao_de_outro_usuario');
END;

CREATE TRIGGER trg_transacoes_sugestao_update
BEFORE UPDATE OF sugestao_categoria_id, usuario_id ON transacoes
WHEN NEW.sugestao_categoria_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM categorias
                      WHERE id = NEW.sugestao_categoria_id AND usuario_id = NEW.usuario_id)
BEGIN
    SELECT RAISE(ABORT, 'sugestao_de_outro_usuario');
END;

-- ------------------------------------------------------------------------- regras

CREATE TABLE regras_nova (
    id            INTEGER PRIMARY KEY,
    usuario_id    INTEGER NOT NULL REFERENCES usuarios (id),
    padrao        TEXT    NOT NULL CHECK (length(padrao) > 0),
    sinal         TEXT    NOT NULL CHECK (sinal IN ('debito', 'credito')),
    categoria_id  INTEGER NOT NULL,
    ativa         INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0, 1)),
    criada_em     TEXT    NOT NULL,
    atualizada_em TEXT    NOT NULL,
    UNIQUE (usuario_id, padrao, sinal),
    FOREIGN KEY (usuario_id, categoria_id) REFERENCES categorias (usuario_id, id)
        ON DELETE CASCADE
) STRICT;

INSERT INTO regras_nova (id, usuario_id, padrao, sinal, categoria_id, ativa, criada_em,
                         atualizada_em)
SELECT id, 1, padrao, sinal, categoria_id, ativa, criada_em, atualizada_em FROM regras;

DROP TABLE regras;
ALTER TABLE regras_nova RENAME TO regras;

CREATE INDEX idx_regras_categoria ON regras (usuario_id, categoria_id);

-- ------------------------------------------------------------------ resumo_diario
-- Recalculada a partir de `transacoes` (sempre derivavel). `categoria_id = 0` = sem categoria.

DROP TABLE resumo_diario;

CREATE TABLE resumo_diario (
    usuario_id     INTEGER NOT NULL,
    data           TEXT    NOT NULL CHECK (length(data) = 10),
    categoria_id   INTEGER NOT NULL CHECK (categoria_id >= 0),
    debito         INTEGER NOT NULL CHECK (debito IN (0, 1)),
    soma_centavos  INTEGER NOT NULL,
    quantidade     INTEGER NOT NULL CHECK (quantidade >= 0),
    PRIMARY KEY (usuario_id, data, categoria_id, debito)
) STRICT, WITHOUT ROWID;

INSERT INTO resumo_diario (usuario_id, data, categoria_id, debito, soma_centavos, quantidade)
SELECT usuario_id, data, ifnull(categoria_id, 0), valor_centavos < 0, sum(valor_centavos),
       count(*)
FROM transacoes
GROUP BY usuario_id, data, ifnull(categoria_id, 0), valor_centavos < 0;

CREATE TRIGGER trg_resumo_diario_insert AFTER INSERT ON transacoes
BEGIN
    INSERT INTO resumo_diario (usuario_id, data, categoria_id, debito, soma_centavos, quantidade)
    VALUES (NEW.usuario_id, NEW.data, ifnull(NEW.categoria_id, 0), NEW.valor_centavos < 0,
            NEW.valor_centavos, 1)
    ON CONFLICT (usuario_id, data, categoria_id, debito) DO UPDATE SET
        soma_centavos = soma_centavos + excluded.soma_centavos,
        quantidade = quantidade + 1;
END;

CREATE TRIGGER trg_resumo_diario_delete AFTER DELETE ON transacoes
BEGIN
    UPDATE resumo_diario
       SET soma_centavos = soma_centavos - OLD.valor_centavos, quantidade = quantidade - 1
     WHERE usuario_id = OLD.usuario_id AND data = OLD.data
       AND categoria_id = ifnull(OLD.categoria_id, 0) AND debito = (OLD.valor_centavos < 0);
    DELETE FROM resumo_diario
     WHERE usuario_id = OLD.usuario_id AND data = OLD.data
       AND categoria_id = ifnull(OLD.categoria_id, 0) AND debito = (OLD.valor_centavos < 0)
       AND quantidade = 0;
END;

CREATE TRIGGER trg_resumo_diario_update
AFTER UPDATE OF usuario_id, data, categoria_id, valor_centavos ON transacoes
BEGIN
    UPDATE resumo_diario
       SET soma_centavos = soma_centavos - OLD.valor_centavos, quantidade = quantidade - 1
     WHERE usuario_id = OLD.usuario_id AND data = OLD.data
       AND categoria_id = ifnull(OLD.categoria_id, 0) AND debito = (OLD.valor_centavos < 0);
    DELETE FROM resumo_diario
     WHERE usuario_id = OLD.usuario_id AND data = OLD.data
       AND categoria_id = ifnull(OLD.categoria_id, 0) AND debito = (OLD.valor_centavos < 0)
       AND quantidade = 0;
    INSERT INTO resumo_diario (usuario_id, data, categoria_id, debito, soma_centavos, quantidade)
    VALUES (NEW.usuario_id, NEW.data, ifnull(NEW.categoria_id, 0), NEW.valor_centavos < 0,
            NEW.valor_centavos, 1)
    ON CONFLICT (usuario_id, data, categoria_id, debito) DO UPDATE SET
        soma_centavos = soma_centavos + excluded.soma_centavos,
        quantidade = quantidade + 1;
END;

-- ------------------------------------------------------------- ativos_acompanhados
-- `usuario_id` NULO = lista da casa (o seed e tudo o que ja existe); preenchido = pessoal.

CREATE TABLE ativos_acompanhados_nova (
    id         INTEGER PRIMARY KEY,
    usuario_id INTEGER REFERENCES usuarios (id) ON DELETE CASCADE,
    codigo     TEXT    NOT NULL
                       CHECK (length(codigo) BETWEEN 1 AND 15
                              AND codigo NOT GLOB '*[^A-Z0-9.^=-]*'),
    nome       TEXT    NOT NULL CHECK (length(nome) BETWEEN 1 AND 80),
    tipo       TEXT    NOT NULL
                       CHECK (tipo IN ('indice', 'acao', 'fii', 'etf', 'moeda', 'commodity')),
    ordem      INTEGER NOT NULL DEFAULT 0,
    ativo      INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0, 1)),
    situacao   TEXT    NOT NULL DEFAULT 'ok'
                       CHECK (situacao IN ('ok', 'indisponivel', 'nao_encontrado'))
) STRICT;

INSERT INTO ativos_acompanhados_nova (id, usuario_id, codigo, nome, tipo, ordem, ativo, situacao)
SELECT id, NULL, codigo, nome, tipo, ordem, ativo, situacao FROM ativos_acompanhados;

DROP TABLE ativos_acompanhados;
ALTER TABLE ativos_acompanhados_nova RENAME TO ativos_acompanhados;

CREATE UNIQUE INDEX idx_ativos_dono_codigo ON ativos_acompanhados (ifnull(usuario_id, 0), codigo);

-- ------------------------------------------------------------------------ tarefas
-- Classificacao: dono das transacoes. Mercado: nulo (tarefa da casa).

ALTER TABLE tarefas ADD COLUMN usuario_id INTEGER REFERENCES usuarios (id);

UPDATE tarefas SET usuario_id = 1 WHERE tipo = 'classificar';

CREATE INDEX idx_tarefas_usuario ON tarefas (usuario_id);
