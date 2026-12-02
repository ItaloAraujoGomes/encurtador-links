// Carregado antes de cada arquivo de teste e2e (veja "setupFiles" em jest-e2e.json)
// Força o app a usar o banco de TESTE, nunca o de desenvolvimento.
export const TEST_DATABASE_URL =
    process.env.TEST_DATABASE_URL ??
    'postgres://encurtador:encurtador@localhost:5440/encurtador_test';

process.env.DATABASE_URL = TEST_DATABASE_URL