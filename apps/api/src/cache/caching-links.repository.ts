import { Logger } from "@nestjs/common";
import { describeError } from "../database/describe-error";
import { Link, NewLink } from "../links/link";
import { LinkLookup, LinksRepository, RecentLinks } from "../links/links.repository";
import { LinkCache } from "./link-cache";

/**
 * Decorador de LinksRepository com cache-aside:
 * lê do cache; no miss, lê do repositório de verdade e grava no cache.
 * Requisições simultâneas para o mesmo código compartilham a mesma consulta.
 * Qualquer falha do cache é tratada como miss: o cache nunca derruba a API.
 */
export class CachingLinksRepository extends LinksRepository {
    private readonly logger = new Logger(CachingLinksRepository.name)
    private readonly inFlight = new Map<string, Promise<LinkLookup>>()

    constructor(
        private readonly inner: LinksRepository,
        private readonly cache: LinkCache,
    ) {
        super()
    }

    async insert(link: NewLink): Promise<Link | null> {
        const created = await this.inner.insert(link);
        // Quem consultou este código ANTES de ele existir deixou um "não existe" no cache.
        if (created) await this.safely(() => this.cache.invalidate(created.code))
        return created
    }

    async findByCode(code: string): Promise<LinkLookup> {
        const cached = await this.safely(() => this.cache.get(code));
        if (cached?.status === 'hit') return { link: cached.link, servedBy: 'cache' };
        if (cached?.status === 'negative') return { link: null, servedBy: 'cache' };

        // Coalescência: se já há uam consulta deste código em andamento, espera por ela.
        const pending = this.inFlight.get(code);
        if (pending) {
            const shared = await pending;
            return { ...shared, servedBy: `${shared.servedBy} (coalescido)` }
        }

        const lookup = this.loadAndCache(code).finally(() => this.inFlight.delete(code));
        this.inFlight.set(code, lookup);
        return lookup;
    }

    findRecent(limit: number): Promise<RecentLinks> {
        // A listagem muda a cada link criado: passa direto, sem cache.
        return this.inner.findRecent(limit)
    }

    private async loadAndCache(code: string): Promise<LinkLookup> {
        const lookup = await this.inner.findByCode(code);
        const found = lookup.link;
        await this.safely(() => 
            found ? this.cache.setLink(found) : this.cache.setMissing(code)
        );
        return lookup
    }

    /** Executa uma operação de cache; se falhar, registra e devolve null. */
    private async safely<T>(operation: () => Promise<T>): Promise<T | null> {
        try {
            return await operation();
        } catch (err) {
            this.logger.warn(`Cache indisponível (${describeError(err)}); seguindo sem cache`)
            return null
        }
    }
}