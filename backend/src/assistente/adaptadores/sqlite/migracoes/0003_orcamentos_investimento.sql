-- 0003_orcamentos_investimento: metas mensais por categoria (RF-04) e flag de investimento (RF-07).
-- Aditivo: tabela nova + coluna com DEFAULT. A meta some junto com a categoria (CASCADE).

CREATE TABLE orcamentos (
    categoria_id    INTEGER PRIMARY KEY REFERENCES categorias (id) ON DELETE CASCADE,
    limite_centavos INTEGER NOT NULL CHECK (limite_centavos > 0),
    criado_em       TEXT    NOT NULL
) STRICT;

ALTER TABLE categorias
    ADD COLUMN investimento INTEGER NOT NULL DEFAULT 0 CHECK (investimento IN (0, 1));

-- Bancos da Fase 1 ja tem o seed aplicado: marca a categoria padrao "Investimentos".
-- Em banco novo a tabela esta vazia aqui; o seed marca o flag pela propria semente.
UPDATE categorias SET investimento = 1
 WHERE padrao = 1 AND tipo = 'neutra' AND nome_normalizado = 'investimentos';
