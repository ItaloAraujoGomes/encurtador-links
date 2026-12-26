import { Pool } from "pg";
import { withTransaction } from "../database/transaction";
import { LinkEvent } from "./link-event";

/** Quem de fato publica (o Kafka no processo real, um array nos testes). */
export type PublishEvents = (events: LinkEvent[]) => Promise<void>;

interface OutboxRow {
    id: string;
    event_id: string;
    event_type: LinkEvent['type'];
    link_code: string;
    payload: LinkEvent['data'];
    occurred_at: Date;
}

function toEvent(row: OutboxRow, shardId: string): LinkEvent {
    return {
        eventId: row.event_id,
        type: row.event_type,
        code: row.link_code,
        occurredAt: row.occurred_at.toISOString(),
        shard: shardId,
        data: row.payload,
    } as LinkEvent
}

/**
 * Publica um lote de eventos pendentes da outbox de um shard.
 * Só marca como publicado depois que o broker confirmou: se publicar falhar
 * (ou o processo morrer no meio), o lote volta na próxima passada.
 * Devolve quantos eventos publicou (0 = nada pendente).
 */
export async function relayShard(
    pool: Pool,
    shardId: string,
    publish: PublishEvents,
    batchSize = 100
): Promise<number> {
    return withTransaction(pool, async(client) => {
        const { rows } = await client.query<OutboxRow>(
            `SELECT id, event_id, event_type, link_code, payload, occurred_at
                FROM outbox
            WHERE published_at IS NULL
            ORDER BY id
            LIMIT $1
                FOR UPDATE SKIP LOCKED`,
            [batchSize]
        )
        if (rows.length === 0) return 0;

        await publish(rows.map((row) => toEvent(row, shardId)))

        await client.query(
            'UPDATE outbox SET published_at = now() WHERE id = ANY($1::bigint[])',
            [rows.map((row) => row.id)]
        )
        return rows.length
    })
}