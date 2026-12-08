import { Inject, Injectable, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { createPool } from '../database/create-pool';
import { DatabaseRouter } from '../database/database-router';
import { HashRing } from './hash-ring';

export interface Shard {
  id: string;
  primary: Pool;
  replica: Pool | null;
  db: DatabaseRouter;
}

/**
 * Conhece todos os shards e decide, pelo anel de consistent hashing,
 * qual deles é o dono de cada código.
 */
@Injectable()
export class ShardRegistry implements OnApplicationShutdown {
  private readonly shards = new Map<string, Shard>();
  private readonly ring: HashRing;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    for (const { id, primaryUrl, replicaUrl } of config.shards) {
      const primary = createPool(`${id}:primary`, primaryUrl);
      const replica = replicaUrl ? createPool(`${id}:replica`, replicaUrl) : null;
      const db = new DatabaseRouter(primary, replica, `DatabaseRouter:${id}`);
      this.shards.set(id, { id, primary, replica, db });
    }
    this.ring = new HashRing(this.shards.keys(), config.ringVirtualNodes);
  }

  /** Shard dono do código, segundo o anel. */
  ownerOf(code: string): Shard {
    return this.get(this.ring.getNode(code));
  }

  get(id: string): Shard {
    const shard = this.shards.get(id);
    if (!shard) throw new Error(`shard desconhecido: ${id}`);
    return shard;
  }

  /** Todos os shards, na ordem da configuração. */
  all(): Shard[] {
    return [...this.shards.values()];
  }

  /** Fração do anel de cada shard (de 0 a 1). */
  ringOwnership(): Map<string, number> {
    return this.ring.ownership();
  }

  async onApplicationShutdown(): Promise<void> {
    const pools = this.all().flatMap((shard) =>
      shard.replica ? [shard.primary, shard.replica] : [shard.primary],
    );
    await Promise.all(pools.map((pool) => pool.end()));
  }
}