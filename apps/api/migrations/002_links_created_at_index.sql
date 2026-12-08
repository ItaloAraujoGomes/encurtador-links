-- Apoia a listagem "mais recentes" (GET /api/links): cada shard devolve
-- o seu top-N por data de criação usando este índice, sem ordenar a tabela toda.
CREATE INDEX links_created_at_idx ON links (created_at DESC);