-- 0006_nome_dolar: corrige o acento do nome do ativo semeado pela 0005 ('Dolar' -> 'Dólar').
-- So toca na linha do seed que o usuario nao renomeou (WHERE com o nome original):
-- idempotente e sem efeito se o ativo foi removido ou renomeado.
--
-- Rollback (manual; so cosmetico):
--   UPDATE ativos_acompanhados SET nome = 'Dolar' WHERE codigo = 'USDBRL=X' AND nome = 'Dólar';

UPDATE ativos_acompanhados SET nome = 'Dólar' WHERE codigo = 'USDBRL=X' AND nome = 'Dolar';
