import { Link, NewLink } from "./link";

export interface LinkLookup {
    link: Link | null;
    /** De onde a leitura veio: "primary", "replica" (e, na fase 6, "cache"). */
    servedBy: string
}

export abstract class LinksRepository {
    /** Insere o link. Devolve null se o código já existir (colisão).*/
    abstract insert(link: NewLink): Promise<Link | null>

    abstract findByCode(code: string): Promise<LinkLookup>
}