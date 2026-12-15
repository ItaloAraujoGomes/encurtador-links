import { Pool } from 'pg';
import { parseShardList } from '../src/config/app-config';
import { HashRing } from '../src/sharding/hash-ring';
import { rebalance } from '../src/sharding/rebalancer';
import { TEST_SHARDS } from './test-env';

const before = new HashRing(['a', 'b', 'c']);
const after = new HashRing(['a', 'b', 'c', 'd']);
const codes = Array.from({ length: 200 }, (_, i) => `rb${String(i).padStart(5, '0')}`);
const expectedMoves = codes.filter((code) => before.getNode(code) !== after.getNode(code));
const quiet = () => undefined;

describe('Rebalanceamento de 3 para 4 shards (e2e)', () => {
  const pools = new Map<string, Pool>();

  async function countPerShard(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const [id, pool] of pools) {
      const result = await pool.query<{ count: string }>(
        'SELECT count(*) AS count FROM links',
      );
      counts[id] = Number(result.rows[0].count);
    }
    return counts;
  }

  beforeAll(async () => {
    for (const [id, url] of parseShardList(TEST_SHARDS)) {
      pools.set(id, new Pool({ connectionString: url }));
    }
    await Promise.all([...pools.values()].map((pool) => pool.query('TRUNCATE links')));

    // Situação inicial: cada link no dono do anel ANTIGO (a, b, c).
    for (const code of codes) {
      await pools
        .get(before.getNode(code))!
        .query('INSERT INTO links (code, target_url) VALUES ($1, $2)', [
          code,
          `https://example.com/${code}`,
        ]);
    }
  });

  afterAll(async () => {
    await Promise.all([...pools.values()].map((pool) => pool.end()));
  });

  it('a simulação conta o que vai mover e não altera nada', async () => {
    const countsBefore = await countPerShard();
    const stats = await rebalance({ pools, from: before, to: after, dryRun: true, log: quiet });
    expect(stats.scanned).toBe(codes.length);
    expect(stats.moved).toBe(expectedMoves.length);
    expect(await countPerShard()).toEqual(countsBefore);
  });

  it('move só as chaves cujo dono mudou, e todas para o shard novo', async () => {
    const stats = await rebalance({ pools, from: before, to: after, log: quiet });
    expect(expectedMoves.length).toBeGreaterThan(0);
    expect(stats.moved).toBe(expectedMoves.length);
    for (const route of Object.keys(stats.movedByRoute)) {
      expect(route.endsWith('->d')).toBe(true);
    }
  });

  it('depois do rebalanceamento, cada código está só no dono novo', async () => {
    for (const code of codes) {
      const owner = after.getNode(code);
      for (const [id, pool] of pools) {
        const { rowCount } = await pool.query('SELECT 1 FROM links WHERE code = $1', [code]);
        expect(rowCount).toBe(id === owner ? 1 : 0);
      }
    }
  });

  it('rodar de novo não move nada (idempotente)', async () => {
    const stats = await rebalance({ pools, from: before, to: after, log: quiet });
    expect(stats.moved).toBe(0);
  });
});