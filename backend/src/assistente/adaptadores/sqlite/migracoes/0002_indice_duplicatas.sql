-- 0002_indice_duplicatas: indice parcial para o filtro `possivel_duplicata` de GET /transacoes.
-- Aditivo (so cria indice); as marcadas sao poucas, entao o indice parcial e pequeno.

CREATE INDEX IF NOT EXISTS idx_transacoes_possivel_duplicata
    ON transacoes (data)
    WHERE possivel_duplicata = 1;
