import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { Redis } from 'ioredis'
import { Pool } from 'pg';
import { REDIS_CLIENT } from '../cache/redis-client';
import { describeError } from '../database/describe-error';
import { ShardRegistry } from '../sharding/shard-registry';

interface NodeHealth {
  status: 'up' | 'down';
  latencyMs?: number;
  inRecovery?: boolean;
  error?: string;
}

interface ShardHealth {
  primary: NodeHealth;
  replica?: NodeHealth
}

interface CacheHealth {
  status: 'up' | 'down' | 'disabled';
  latencyMs?: number;
  error?: string;
}

async function probe(pool: Pool): Promise<NodeHealth> {
  const startedAt = Date.now();
  try {
    const result = await pool.query<{ in_recovery: boolean }>(
      'SELECT pg_is_in_recovery() AS in_recovery',
    );
    return {
      status: 'up',
      latencyMs: Date.now() - startedAt,
      inRecovery: result.rows[0].in_recovery,
    };
  } catch (err) {
    return { status: 'down', error: describeError(err) };
  }
}

async function probeCache(redis: Redis | null): Promise<CacheHealth> {
  if (!redis) return { status: 'disabled'}
  const startedAt = Date.now();
  try {
    await redis.ping();
    return { status: 'up', latencyMs: Date.now() - startedAt }
  } catch (err) {
    return { status: 'down', error: describeError(err) }
  }
}

@Controller('api/health')
export class HealthController {
  constructor(
    private readonly shards: ShardRegistry,
    @Inject(REDIS_CLIENT) private readonly redis: Redis | null
  ) {}

  @Get()
  async check() {
    const [entries, cache] = await Promise.all([
      Promise.all(
        this.shards.all().map(async (shard): Promise<[string, ShardHealth]> => {
          const [primary, replica] = await Promise.all([
            probe(shard.primary),
            shard.replica ? probe(shard.replica) : Promise.resolve(undefined),
          ]);
          return [shard.id, replica ? { primary, replica } : { primary }];
        }),
      ),
      probeCache(this.redis),
    ]);

    const primariesDown = entries.filter(([, health]) => health.primary.status === 'down').length
    const replicasDown = entries.filter(([, health]) => health.replica?.status === 'down').length
    const degraded = primariesDown > 0 || replicasDown > 0 || cache.status === 'down';
    const body = {
      status: degraded ? 'degraded' : 'ok',
      shards: Object.fromEntries(entries),
      cache
    }

    // Todos os shards fora: nada funciona, a instância está indisponível.
    // Só alguns fora: é falha parcial; a instância segue servindo o resto.
    if (primariesDown === entries.length) {
      throw new ServiceUnavailableException({ ...body, status: 'error' })
    }
    return body
  }

}