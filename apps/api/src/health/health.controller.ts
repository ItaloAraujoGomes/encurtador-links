import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Pool } from 'pg';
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

@Controller('api/health')
export class HealthController {
  constructor(private readonly shards: ShardRegistry) {}

  @Get()
  async check() {
    const entries = await Promise.all(
      this.shards.all().map(async (shard): Promise<[string, ShardHealth]> => {
        const [primary, replica] = await Promise.all([
          probe(shard.primary),
          shard.replica ? probe(shard.replica) : Promise.resolve(undefined)
        ])
        return [shard.id, replica ? { primary, replica }: { primary }]
      })
    )

    const primariesDown = entries.filter(([, health]) => health.primary.status === 'down').length
    const replicasDown = entries.filter(([, health]) => health.replica?.status === 'down').length
    const body = {
      status: primariesDown > 0 || replicasDown > 0 ? 'degraded' : 'ok',
      shards: Object.fromEntries(entries)
    }

    // Todos os shards fora: nada funciona, a instância está indisponível.
    // Só alguns fora: é falha parcial; a instância segue servindo o resto.
    if (primariesDown === entries.length) {
      throw new ServiceUnavailableException({ ...body, status: 'error' })
    }
    return body
  }

}