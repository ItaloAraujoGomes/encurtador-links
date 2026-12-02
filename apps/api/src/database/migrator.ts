import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";

// Funciona tanto a partir de src/database (ts-node, jest)
// quanto de dist/database (código compilado): os dois estão
// dois níveis abaixo de apps/api.
export const MIGRATIONS_DIR = join(__dirname, '..', '..', 'migrations');

// Número arbitrário, fixo, que identifica "a trava de migração" no Postgres.
const MIGRATION_LOCK_ID = 727_001

export async function runMigrations(
    pool: Pool,
    dir: string = MIGRATIONS_DIR,
    log: (message: string) => void = console.log,
): Promise<string[]> {
    const client = await pool.connect()
    try {
        await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);

        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
            version     text        PRIMARY KEY,
            applied_at  timestamptz NOT NULL DEFAULT now()
            )
            `)

        const { rows } = await client.query<{ version: string }>(
            'SELECT version from schema_migrations'
        )
        const alreadyApplied = new Set(rows.map((row) => row.version))

        const files = (await readdir(dir))
            .filter((file) => file.endsWith('.sql'))
            .sort()

        const appliedNow: string[] = []
        for (const file of files) {
            const version = file.replace(/\.sql$/, '')
            if (alreadyApplied.has(version)) continue

            const sql = await readFile(join(dir, file), 'utf8')
            await client.query('BEGIN')
            try {
                await client.query(sql)
                await client.query(
                    'INSERT INTO schema_migrations (version) VALUES ($1)',
                    [version],
                )
                await client.query('COMMIT')
            } catch (err) {
                await client.query('ROLLBACK')
                throw new Error(`Falha na migração ${file}: ${(err as Error).message}`)
            }
            appliedNow.push(version)
            log(`migração aplicada: ${file}`)
        }
        return appliedNow
    } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID])
        client.release()
    }
}