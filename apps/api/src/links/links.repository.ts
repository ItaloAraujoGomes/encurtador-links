import { Link, NewLink } from "./link";

export abstract class LinksRepository {
    /** Insere o link. Devolve null se o código já existir (colisão).*/
    abstract insert(link: NewLink): Promise<Link | null>

    abstract findByCode(code: string): Promise<Link | null>
}