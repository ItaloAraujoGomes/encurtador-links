import { Inject, Injectable } from "@nestjs/common";
import { Pool } from "pg";
import { DatabaseRouter } from "../database/database-router";
import { Link, NewLink } from "./link";
import { LinkLookup, LinksRepository } from "./links.repository";

interface LinkRow {
    code: string
    target_url: string
    created_at: Date
}

function toLink(row: LinkRow): Link{
    return {
        code: row.code,
        targetUrl: row.target_url,
        createdAt: row.created_at
    }
}

@Injectable()
export class PgLinksRepository extends LinksRepository {
    constructor(private readonly db: DatabaseRouter) {
        super()
    }

    async insert(link: NewLink): Promise<Link | null> {
        const result = await this.db.write((pool) =>
            pool.query<LinkRow>(
                `INSERT INTO links (code, target_url)
                VALUES ($1, $2)
                ON CONFLICT (code) DO NOTHING
                RETURNING code, target_url, created_at`,
                [link.code, link.targetUrl]
            )
        )
        return result.rows[0] ? toLink(result.rows[0]) : null
    }

    async findByCode(code: string): Promise<LinkLookup> {
        const { value, node } = await this.db.read((pool) => 
        selectByCode(pool, code)
        )
        return { link: value ? toLink(value) : null, servedBy: node}
    }
}

async function selectByCode(pool: Pool, code: string): Promise<LinkRow | null> {
    const result = await pool.query<LinkRow>(
        'SELECT code, target_url, created_at FROM links WHERE code = $1',
         [code]
    )
    return result.rows[0] ?? null
}