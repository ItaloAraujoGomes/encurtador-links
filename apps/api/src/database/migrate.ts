import { Pool } from 'pg';
import { loadConfig } from '../config/app-config';
import { runMigrations } from './migrator';

async function main(): Promise<void> {
  const config = loadConfig();
  // Cada shard é um banco independente: todos precisam do mesmo schema.
  // Réplicas, se houver, recebem o schema pelo WAL do seu primário.
  for (const shard of config.shards) {
    const pool = new Pool({ connectionString: shard.primaryUrl });
    try {
      const applied = await runMigrations(pool, undefined, (message) =>
        console.log(`[${shard.id}] ${message}`),
      );
      console.log(
        `[${shard.id}] ` +
          (applied.length > 0
            ? `${applied.length} migração(ões) aplicada(s).`
            : 'Nenhuma migração pendente.'),
      );
    } finally {
      await pool.end();
    }
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});