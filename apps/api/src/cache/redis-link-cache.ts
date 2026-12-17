import { Redis } from 'ioredis';
import { Link } from '../links/link';
import { CacheLookup, LinkCache } from './link-cache';

/** Valor gravado para "este código não existe." */
const MISSING = '-';

/** Formato compacto do link no Redis. */
interface CachedLink {
    u: string;
    c: string;
}

export interface RedisLinkCacheOptions {
    prefix: string;
    ttlSeconds: number;
    negativeTtlSeconds: number;
}

export class RedisLinkCache extends LinkCache {
    constructor(
        private readonly redis: Redis,
        private readonly options: RedisLinkCacheOptions
    ) {
        super()
    }

    async get(code: string): Promise<CacheLookup> {
        const raw = await this.redis.get(this.key(code));
        if (raw === null) return { status: 'miss' };
        if (raw === MISSING) return { status: 'negative' };
        const cached = JSON.parse(raw) as CachedLink;
        return {
            status: 'hit',
            link: { code, targetUrl: cached.u, createdAt: new Date(cached.c)}
        }
    }

    async setLink(link: Link): Promise<void> {
        const value: CachedLink = { u: link.targetUrl, c: link.createdAt.toISOString() };
        await this.redis.set(
            this.key(link.code),
            JSON.stringify(value),
            'EX',
            withJitter(this.options.ttlSeconds)
        )
    }

    async setMissing(code: string): Promise<void> {
        await this.redis.set(this.key(code), MISSING, 'EX', this.options.negativeTtlSeconds)
    }

    async invalidate(code: string): Promise<void> {
        await this.redis.del(this.key(code))
    }

    private key(code: string): string {
        return `${this.options.prefix}:link:${code}`
    }
}

/** TTL com variação de ±10%, para entradas criadas juntas não expirarem juntas. */
export function withJitter(ttlSeconds: number): number {
    const delta = Math.floor(ttlSeconds * 0.1 * (Math.random() * 2 - 1));
    return Math.max(1, ttlSeconds + delta)
}