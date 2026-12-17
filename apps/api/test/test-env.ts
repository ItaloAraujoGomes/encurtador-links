// Carregado antes de cada arquivo de teste e2e (veja "setupFiles" em jest-e2e.json).
// Força o app a usar os bancos de TESTE: o encurtador_test de cada shard.
export const TEST_SHARDS =
  process.env.TEST_SHARDS ??
  [
    'a=postgres://encurtador:encurtador@localhost:5440/encurtador_test',
    'b=postgres://encurtador:encurtador@localhost:5441/encurtador_test',
    'c=postgres://encurtador:encurtador@localhost:5442/encurtador_test',
    'd=postgres://encurtador:encurtador@localhost:5443/encurtador_test',
  ].join(',');

/** Banco 1 do Redis local: separado do banco 0, usado no desenvolvimento. */
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:3110/1'

process.env.SHARDS = TEST_SHARDS;
// Os testes rodam sem réplicas, mesmo que o terminal tenha SHARD_REPLICAS definido.
process.env.SHARD_REPLICAS = '';
// E sem rebalanceamento em andamento, salvo no teste que o liga de propósito.
process.env.RING_PREVIOUS_SHARDS = '';
// E sem cache, salvo no teste do cache: os outros testes conferem X-Served-By
// e esperam ver o shard, não "cache".
process.env.REDIS_URL = ''