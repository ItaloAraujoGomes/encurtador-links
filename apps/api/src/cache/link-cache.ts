import { Link } from "../links/link";

export type CacheLookup =
    | { status: 'hit', link: Link }
    | { status: 'negative' }
    | { status: 'miss' }

/** Porta do cache de links. A aplicação não sabe se atrás há Redis ou nada. */
export abstract class LinkCache {
    abstract get(code: string): Promise<CacheLookup>;

    abstract setLink(link: Link): Promise<void>;

    /** Grava "este código não existe" (cache negativo). */
    abstract setMissing(code: string): Promise<void>;

    abstract invalidate(code: string): Promise<void>;
}

/** Cache desligado: tudo é miss, nada é gravado. */
export class NoopLinkCache extends LinkCache {
    async get(): Promise<CacheLookup> {
        return { status: 'miss' }
    }

    async setLink(): Promise<void> {}
    
    async setMissing(): Promise<void> {}

    async invalidate(): Promise<void> {}
}