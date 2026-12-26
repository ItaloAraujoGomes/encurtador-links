import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { describeError } from '../database/describe-error';
import { ShardRegistry } from '../sharding/shard-registry';
import { outboxInsert } from './outbox';

/**
 * Registra cliques na outbox do shard dono do código, SEM atrasar o redirect.
 * Guarda as gravações em andamento para esperar por elas no encerramento.
 */
@Injectable()
export class ClickRecorder implements BeforeApplicationShutdown {
  private readonly logger = new Logger(ClickRecorder.name);
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly shards: ShardRegistry) {}

  record(code: string, referrer: string | null): void {
    const task: Promise<void> = this.write(code, referrer)
      .catch((err: unknown) => {
        this.logger.warn(`Clique em ${code} não registrado: ${describeError(err)}`);
      })
      .finally(() => this.pending.delete(task));
    this.pending.add(task);
  }

  /** Espera todas as gravações em andamento (usado no encerramento e nos testes). */
  async flush(): Promise<void> {
    await Promise.allSettled([...this.pending]);
  }

  // Chamado pelo Nest antes do onApplicationShutdown, ou seja, antes de os
  // pools do Postgres (ShardRegistry) serem fechados.
  async beforeApplicationShutdown(): Promise<void> {
    await this.flush();
  }

  private async write(code: string, referrer: string | null): Promise<void> {
    const shard = this.shards.ownerOf(code);
    await shard.db.write((pool) =>
      pool.query(
        outboxInsert({
          eventId: randomUUID(),
          type: 'LinkClicked',
          code,
          data: { referrer },
        }),
      ),
    );
  }
}