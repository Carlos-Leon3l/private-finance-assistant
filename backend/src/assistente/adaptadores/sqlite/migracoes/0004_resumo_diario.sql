-- 0004_resumo_diario: pre-agregacao diaria para GET /analise (RNF-02: p95 < 150 ms com
-- 24 meses x 10 mil lancamentos/mes). Expand-only: cria tabela, gatilhos e indice; nao altera
-- nem remove nada existente e nenhum codigo anterior depende dela.
--
-- `resumo_diario` guarda, por (data, categoria, sinal), a soma e a contagem das transacoes.
-- `categoria_id = 0` representa "sem categoria" (ids reais comecam em 1; sem FK de proposito).
-- `debito = 1` quando `valor_centavos < 0` (valor zero conta como credito, como `Transacao.sinal`).
-- Os gatilhos mantem a tabela em dia em INSERT, DELETE e UPDATE de data/categoria/valor
-- (inclusive remocoes em cascata), de modo que ela e sempre derivavel de `transacoes`.

CREATE TABLE resumo_diario (
    data           TEXT    NOT NULL CHECK (length(data) = 10),
    categoria_id   INTEGER NOT NULL CHECK (categoria_id >= 0),
    debito         INTEGER NOT NULL CHECK (debito IN (0, 1)),
    soma_centavos  INTEGER NOT NULL,
    quantidade     INTEGER NOT NULL CHECK (quantidade >= 0),
    PRIMARY KEY (data, categoria_id, debito)
) STRICT, WITHOUT ROWID;

INSERT INTO resumo_diario (data, categoria_id, debito, soma_centavos, quantidade)
SELECT data, ifnull(categoria_id, 0), valor_centavos < 0, sum(valor_centavos), count(*)
FROM transacoes
GROUP BY data, ifnull(categoria_id, 0), valor_centavos < 0;

CREATE TRIGGER trg_resumo_diario_insert AFTER INSERT ON transacoes
BEGIN
    INSERT INTO resumo_diario (data, categoria_id, debito, soma_centavos, quantidade)
    VALUES (NEW.data, ifnull(NEW.categoria_id, 0), NEW.valor_centavos < 0, NEW.valor_centavos, 1)
    ON CONFLICT (data, categoria_id, debito) DO UPDATE SET
        soma_centavos = soma_centavos + excluded.soma_centavos,
        quantidade = quantidade + 1;
END;

CREATE TRIGGER trg_resumo_diario_delete AFTER DELETE ON transacoes
BEGIN
    UPDATE resumo_diario
       SET soma_centavos = soma_centavos - OLD.valor_centavos, quantidade = quantidade - 1
     WHERE data = OLD.data AND categoria_id = ifnull(OLD.categoria_id, 0)
       AND debito = (OLD.valor_centavos < 0);
    DELETE FROM resumo_diario
     WHERE data = OLD.data AND categoria_id = ifnull(OLD.categoria_id, 0)
       AND debito = (OLD.valor_centavos < 0) AND quantidade = 0;
END;

CREATE TRIGGER trg_resumo_diario_update
AFTER UPDATE OF data, categoria_id, valor_centavos ON transacoes
BEGIN
    UPDATE resumo_diario
       SET soma_centavos = soma_centavos - OLD.valor_centavos, quantidade = quantidade - 1
     WHERE data = OLD.data AND categoria_id = ifnull(OLD.categoria_id, 0)
       AND debito = (OLD.valor_centavos < 0);
    DELETE FROM resumo_diario
     WHERE data = OLD.data AND categoria_id = ifnull(OLD.categoria_id, 0)
       AND debito = (OLD.valor_centavos < 0) AND quantidade = 0;
    INSERT INTO resumo_diario (data, categoria_id, debito, soma_centavos, quantidade)
    VALUES (NEW.data, ifnull(NEW.categoria_id, 0), NEW.valor_centavos < 0, NEW.valor_centavos, 1)
    ON CONFLICT (data, categoria_id, debito) DO UPDATE SET
        soma_centavos = soma_centavos + excluded.soma_centavos,
        quantidade = quantidade + 1;
END;

-- Maiores gastos: percorre as saidas por valor (mais negativo primeiro) ate achar N no intervalo.
CREATE INDEX idx_transacoes_saida_valor ON transacoes (valor_centavos, data)
    WHERE valor_centavos < 0;

-- Saidas recorrentes: agrupa por descricao so nos ultimos meses, sem tocar na tabela.
CREATE INDEX idx_transacoes_saida_data_descricao ON transacoes (data, descricao_hash)
    WHERE valor_centavos < 0;
