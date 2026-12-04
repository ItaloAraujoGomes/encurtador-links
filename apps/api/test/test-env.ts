// Carregado antes de cada arquivo de teste e2e (veja "setupFiles" em jest-e2e.json).
// Força o app a usar o banco de TESTE, nunca o de desenvolvimento.
// O banco encurtador_test existe nos dois nós: a réplica é cópia do primário.
export const TEST_PRIMARY_URL =
  process.env.TEST_DATABASE_PRIMARY_URL ??
  'postgres://encurtador:encurtador@localhost:5440/encurtador_test';

export const TEST_REPLICA_URL =
  process.env.TEST_DATABASE_REPLICA_URL ??
  'postgres://encurtador:encurtador@localhost:5441/encurtador_test';

process.env.DATABASE_PRIMARY_URL = TEST_PRIMARY_URL;
process.env.DATABASE_REPLICA_URL = TEST_REPLICA_URL;