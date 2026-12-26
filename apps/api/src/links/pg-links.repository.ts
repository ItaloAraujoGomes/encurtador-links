import { Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "crypto";
import { Pool } from "pg";
import { describeError } from "../database/describe-error";
import { withTransaction } from "../database/transaction";
import { outboxInsert } from "../events/outbox";
import { ShardRegistry } from "../sharding/shard-registry";
import { Link, NewLink } from "./link";
import { LinkLookup, LinksRepository, RecentLinks } from "./links.repository";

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
    private readonly logger = new Logger(PgLinksRepository.name)

    constructor(private readonly shards: ShardRegistry) {
        super()
    }

    async insert(link: NewLink): Promise<Link | null> {
        // Durante o rebalanceamento, o código pode existir no dono ANTERIOR (ainda
        // não movido). Tratar isso como colisão impede dois links com o mesmo código.
        const previous = this.shards.previousOwnerOf(link.code);
        if (previous) {
            const existing = await previous.db.read((pool) => selectByCode(pool, link.code))
            if (existing.value) return null
        }

        const shard = this.shards.ownerOf(link.code);
        return shard.db.write((pool) => 
            withTransaction(pool, async (client) => {
                const result = await client.query<LinkRow>(
                    `INSERT INTO links (code, target_url)
                     VALUES ($1, $2)
                     ON CONFLICT (code) DO NOTHING
                     RETURNING code, target_url, created_at`,
                     [link.code, link.targetUrl]
                );
                const row = result.rows[0];
                // Código já existia: nada foi criado, então não há fato a anunciar.
                if (!row) return null;

                // Mesma transação: o link e o evento existem juntos, ou nenhum dos dois.
                await client.query(
                    outboxInsert({
                        eventId: randomUUID(),
                        type: 'LinkCreated',
                        code: row.code,
                        data: { targetUrl: row.target_url, createdAt: row.created_at.toISOString() }
                    })
                )
                return toLink(row)
            })
        )
    }

    async findByCode(code: string): Promise<LinkLookup> {
        const shard = this.shards.ownerOf(code)
        const current = await shard.db.read((pool) => selectByCode(pool, code))
        if (current.value) {
            return { link: toLink(current.value), servedBy: `${shard.id}/${current.node}` }
        }

        // Leitura dupla: o link pode ainda não ter sido movido para o dono novo.
        const previous = this.shards.previousOwnerOf(code);
        if (previous) {
            const old = await previous.db.read((pool) => selectByCode(pool, code))
            if (old.value) {
                return {
                    link: toLink(old.value),
                    servedBy: `${previous.id}/${old.node} (anel anterior)`
                }
            }
        }
        return { link: null, servedBy: `${shard.id}/${current.node}` }
    }

    async findRecent(limit: number): Promise<RecentLinks> {
        const shards = this.shards.all();
        // Scatter: pergunta a todos os shards em paralelo.
        const results = await Promise.allSettled(
            shards.map((shard) => shard.db.read((pool) => selectRecent(pool, limit)))
        )

        // Gather: Junta o que veio, anota quem não respondeu.
        const links: Link[] = []
        const unavailableShards: string[] = [];
        results.forEach((result, index) => {
            const shardId = shards[index].id;
            if (result.status === 'fulfilled') {
                links.push(...(result.value.value ?? []).map(toLink))
            } else {
                unavailableShards.push(shardId)
                this.logger.warn(
                    `Shard ${shardId} não respondeu à listagem: ${describeError(result.reason)}`
                )
            }
        })

        links.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        return { links: links.slice(0, limit), unavailableShards }
    }
}

async function selectByCode(pool: Pool, code: string): Promise<LinkRow | null> {
    const result = await pool.query<LinkRow>(
        'SELECT code, target_url, created_at FROM links WHERE code = $1',
         [code]
    )
    return result.rows[0] ?? null
}

async function selectRecent(pool: Pool, limit: number): Promise<LinkRow[]> {
    const result = await pool.query<LinkRow>(
        'SELECT code, target_url, created_at FROM links ORDER BY created_at DESC LIMIT $1',
        [limit],
    );
    return result.rows
}