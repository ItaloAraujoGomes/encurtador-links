import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Pool } from 'pg';
import { PRIMARY_POOL, REPLICA_POOL } from '../database/database-router';
import { describeError } from '../database/describe-error';

interface NodeHealth {
  status: 'up' | 'down';
  latencyMs?: number;
  inRecovery?: boolean;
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

@Controller('api/health')
export class HealthController {
  constructor(
    @Inject(PRIMARY_POOL) private readonly primary: Pool,
    @Inject(REPLICA_POOL) private readonly replica: Pool,
  ) {}

  @Get()
  async check() {
    const [primary, replica] = await Promise.all([
      probe(this.primary),
      probe(this.replica),
    ]);
    const body = {
      status: replica.status === 'up' ? 'ok' : 'degraded',
      primary,
      replica,
    };
    // Sem primário não há escrita: a API está indisponível de fato.
    // Sem réplica, as leituras caem no primário: a API segue funcionando, degradada.
    if (primary.status === 'down') {
      throw new ServiceUnavailableException({ ...body, status: 'error' });
    }
    return body;
  }

  @Get('replication')
  async replication() {
    const [senders, receiver] = await Promise.all([
      this.primary.query(`
        SELECT application_name,
               state,
               sync_state,
               sent_lsn::text,
               replay_lsn::text,
               pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)::float8
                 AS replay_lag_bytes,
               (EXTRACT(EPOCH FROM replay_lag) * 1000)::float8 AS replay_lag_ms
          FROM pg_stat_replication
      `),
      this.replica.query(`
        SELECT pg_last_wal_receive_lsn()::text AS receive_lsn,
               pg_last_wal_replay_lsn()::text  AS replay_lsn,
               pg_last_xact_replay_timestamp() AS last_replayed_at,
               (EXTRACT(EPOCH FROM now() - pg_last_xact_replay_timestamp()) * 1000)::float8
                 AS ms_since_last_replay
      `),
    ]);
    return { primary: { replicas: senders.rows }, replica: receiver.rows[0] };
  }
}