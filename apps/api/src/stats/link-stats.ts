import { Collection, Document, Filter, MongoServerError } from "mongodb";
import { LinkEvent } from "../events/link-event";

export const LINK_STATS_COLLECTION = 'link_stats';

/** Quantos eventIds recentes cada documento guarda para reconhecer duplicatas. */
export const DEDUP_WINDOW = 500;

/** Um documento por link: a forma exata que a consulta de estatística pede. */
export interface LinkStats {
    /** O código do link. */
    _id: string;
    targetUrl?: string;
    createdAt?: Date;
    clicks: number;
    /** Cliques por dia (UTC), chave "AAAA-MM-DD". */
    clicksByDay: Record<string, number>;
    lastClickAt?: Date;
    recentEventIds: string[];
    updatedAt: Date;
}

export type ApplyOutcome = 'applied' | 'duplicate';

/**
 * A atualização que um evento provoca no documento do link.
 * Comutativa: aplicar os eventos de um link em qualquer ordem dá o mesmo resultado.
 */
export function statsUpdate(event: LinkEvent, now: Date = new Date()): Document {
    const remember = {
        recentEventIds: { $each: [event.eventId], $slice: -DEDUP_WINDOW },
    };

    if (event.type === 'LinkCreated') {
        return {
            $set: {
                targetUrl: event.data.targetUrl,
                createdAt: new Date(event.data.createdAt),
                updatedAt: now,
            },
            // Só se for a cração que inaugura o documento; se um clique veio antes, preserva.
            $setOnInsert: { clicks: 0, clicksByDay: {} },
            $push: remember,
        }
    }

    const day = event.occurredAt.slice(0, 10);
    return {
        $inc: { clicks: 1, [`clicksByDay.${day}`]: 1 },
        $max: { lastClickAt: new Date(event.occurredAt) },
        $set: { updatedAt: now },
        $push: remember,
    }
}

function isDuplicateKey(err: unknown): boolean {
    return err instanceof MongoServerError && err.code === 11000;
}

/** Aplica eventos no MongoDB de forma idempotente */
export class LinkStatsProjection {
    constructor(private readonly stats: Collection<LinkStats>) {}

    async apply(event: LinkEvent): Promise<ApplyOutcome> {
        const filter: Filter<LinkStats> = {
            _id: event.code,
            recentEventIds: { $ne: event.eventId },
        };
        const update = statsUpdate(event)

        try {
            await this.stats.updateOne(filter, update, { upsert: true });
            return 'applied'
        } catch (err) {
            if (!isDuplicateKey(err)) throw err;
        }

        // E11000: o documento existe e o filtro não casou. Ou o evento já foi aplicado...
        const seen = await this.stats.findOne(
            { _id: event.code, recentEventIds: event.eventId },
            { projection: { _id: 1 } },
        );
        if (seen) return 'duplicate'

        // ...ou o documento foi criado por OUTRO evento entre as duas operações: agora o filtro casa.
        await this.stats.updateOne(filter, update, { upsert: true });
        return 'applied'
    }
}