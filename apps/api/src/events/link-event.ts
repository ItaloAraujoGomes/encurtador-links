import type { Message } from "kafkajs";

interface EventBase {
    /** Identidade do evento: é a chave da idempotência no consumidor. */
    eventId: string;
    code: string;
    /** Quando o fato aconteceu, em ISO 8601 (UTC). */
    occurredAt: string;
    /** Shard de onde o evento saiu (diagnóstico). */
    shard: string;
}

export interface LinkCreatedEvent extends EventBase {
    type: 'LinkCreated';
    data: { targetUrl: string; createdAt: string }
}

export interface LinkClickedEvent extends EventBase {
    type: 'LinkClicked';
    data: { referrer: string | null };
}

export type LinkEvent = LinkCreatedEvent | LinkClickedEvent;

const EVENT_TYPES: readonly string[] = ['LinkCreated', 'LinkClicked'];

/** Mensagem Kafka: o código é a chave, para todos os eventos de um link irem à mesma partição. */
export function toKafkaMessage(event: LinkEvent): Message {
    return {
         key: event.code,
         value: JSON.stringify(event),
         headers: { 'event-type': event.type }
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Lê o valor de uma mensagem. Qualquer coisa que não seja um evento válido vira null. */
export function parseLinkEvent(value: Buffer | null): LinkEvent | null {
    if (!value) return null;
    let parsed: unknown;
    try {
        parsed = JSON.parse(value.toString('utf8'))
    } catch {
        return null;
    }
    if (
        !isRecord(parsed) ||
        typeof parsed.eventId !== 'string' ||
        typeof parsed.code !== 'string' ||
        typeof parsed.occurredAt !== 'string' ||
        typeof parsed.shard !== 'string' ||
        typeof parsed.type !== 'string' ||
        !EVENT_TYPES.includes(parsed.type) ||
        !isRecord(parsed.data)
    ) {
        return null;
    }
    return parsed as unknown as LinkEvent;
}