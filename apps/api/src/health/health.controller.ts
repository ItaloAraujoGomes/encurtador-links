import {
    Controller,
    Get,
    Inject,
    ServiceUnavailableException,
} from '@nestjs/common'
import { Pool } from 'pg'
import { PG_POOL } from '../database/database.module'
import { version } from 'os'

@Controller('api/health')
export class HealthController {
    constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

    @Get()
    async check() {
        const startedAt = Date.now()
        try {
            const result = await this.pool.query<{ version: string }>(
                'SELECT version() AS version'
            )
            return {
                status: 'ok',
                database: {
                    statuss: 'up',
                    latencyMs: Date.now() - startedAt,
                    version: result.rows[0].version
                }
            }
        } catch (err) {
            throw new ServiceUnavailableException({
                status: 'error',
                database: { status: 'down', error: (err as Error).message }
            })
        }
    }
}