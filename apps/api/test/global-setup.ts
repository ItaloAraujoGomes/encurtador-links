import { Pool } from "pg";
import { runMigrations } from "../src/database/migrator";
import { TEST_DATABASE_URL } from "./test-env";

// Roda uma vez, antes de todos os arquivos de teste e2e:
// garante que o banco de teste tem o schema mais recente.
export default async function globalSetup(): Promise<void> {
    const pool = new Pool({ connectionString: TEST_DATABASE_URL })
    try {
        await runMigrations(pool, undefined, () => undefined)
    } finally {
        await pool.end()
    }
}