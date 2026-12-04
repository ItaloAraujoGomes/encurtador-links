import { Pool } from "pg";
import { loadConfig } from "../config/app-config";
import { runMigrations } from "./migrator";

async function main(): Promise<void> {
    const config = loadConfig();
    const pool = new Pool({ connectionString: config.databasePrimaryUrl })
    try {
        const applied = await runMigrations(pool)
        console.log(
            applied.length > 0
            ? `${applied.length} migração(ões) aplicadas(s)`
            : 'Nenhuma migração pendente.'
        )
    } finally {
        await pool.end()
    }
}

main().catch((err: unknown) => {
    console.error(err)
    process.exit(1)
})