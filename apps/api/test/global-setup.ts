import { Pool } from 'pg';
import { parseShardList } from '../src/config/app-config';
import { runMigrations } from '../src/database/migrator';
import { TEST_SHARDS } from './test-env';

// Roda uma vez, antes de todos os arquivos de teste e2e:
// aplica as migrações no banco de teste de CADA shard.
export default async function globalSetup(): Promise<void> {
  for (const url of parseShardList(TEST_SHARDS).values()) {
    const pool = new Pool({ connectionString: url });
    try {
      await runMigrations(pool, undefined, () => undefined);
    } finally {
      await pool.end();
    }
  }
}