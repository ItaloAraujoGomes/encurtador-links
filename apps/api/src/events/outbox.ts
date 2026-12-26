import { QueryConfig } from 'pg';
import { LinkEvent } from './link-event';

/** Omit que preserva a união (aplica o Omit a cada tipo da união separadamente). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** O que a aplicação grava; occurredAt vem do banco e shard é conhecido pelo relay. */
export type NewOutboxEvent = DistributiveOmit<LinkEvent, 'occurredAt' | 'shard'>;

/** Monta o INSERT na outbox. Serve tanto para um Pool quanto para um cliente em transação. */
export function outboxInsert(event: NewOutboxEvent): QueryConfig {
  return {
    text: `INSERT INTO outbox (event_id, event_type, link_code, payload)
           VALUES ($1, $2, $3, $4)`,
    values: [event.eventId, event.type, event.code, JSON.stringify(event.data)],
  };
}