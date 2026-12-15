import { Controller, Get, NotFoundException, Param } from '@nestjs/common'
import { Pool } from 'pg'
import { isValidCode } from '../links/code-generator'
import { ShardRegistry } from './shard-registry'

@Controller('api/shards')
export class ShardsController {
    constructor(private readonly shards: ShardRegistry) {}
        /** Cada shard: fração do anel, quantos links tem, se tem réplica. */
        @Get()
        async list() {
            const ownership = this.shards.ringOwnership();
            const shards = await Promise.all(
                this.shards.all().map(async (shard) => ({
                    id: shard.id,
                    ringShare: Number((ownership.get(shard.id) ?? 0).toFixed(4)),
                    links: await countLinks(shard.primary),
                    hasReplica: shard.replica !== null,
                }))
            )
            return { rebalancing: this.shards.isRebalancing, shards }
        }

        /** Em qual shard mora (ou moraria) um código. Não consulta banco. */
        @Get('locate/:code')
        locate(@Param('code') code: string) {
            if (!isValidCode(code)) throw new NotFoundException('Código em formato inválido')
            const previous = this.shards.previousOwnerOf(code)
            return { 
                code,
                shard: this.shards.ownerOf(code).id,
                previousShard: previous ? previous.id : null
                }
        }
}


async function countLinks(pool:Pool): Promise<number | null> {
    try {
        const result = await pool.query<{ count: string}> (
            'SELECT count(*) AS count FROM links'
        )
        return Number(result.rows[0].count)
    } catch {
        return null
    }
}