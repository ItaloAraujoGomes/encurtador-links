-- Executado uma única vez, na primeira subida do PRIMÁRIO (volume vazio).
-- A réplica nunca roda estes scripts: ela nasce como cópia física do primário.

-- Usuário dedicado à replicação: só pode replicar, não é superusuário.
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'replicator';

-- Slot de replicação: o primário guarda o WAL que a réplica "replica1"
-- ainda não confirmou, mesmo que ela fique um tempo desconectada.
SELECT pg_create_physical_replication_slot('replica1');