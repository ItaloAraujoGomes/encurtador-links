import { Link, NewLink } from "./link";

export interface LinkLookup {
    link: Link | null;
    /** De onde a leitura veio, no formato "shard/nó" (ex.: "b/primary").*/
    servedBy: string
}

export interface RecentLinks {
    links: Link[]
    /** Shards que não responderam: se não estiver vazio, o resultado está incompleto. */
    unavailableShards: string[];
}

export abstract class LinksRepository {
    /** Insere o link. Devolve null se o código já existir (colisão).*/
    abstract insert(link: NewLink): Promise<Link | null>

    abstract findByCode(code: string): Promise<LinkLookup>

    /** Os links mais recentes, de todos os shards*/
    abstract findRecent(limit: number): Promise<RecentLinks>;
}
