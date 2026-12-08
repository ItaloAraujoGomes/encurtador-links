import { Logger } from '@nestjs/common'
import { Pool } from 'pg'

export function createPool(name: string, connectionString: string): Pool {
    const pool = new Pool({
        connectionString,
        max: 10,
        connectionTimeoutMillis: 2_000,
        idleTimeoutMillis: 30_000,
        application_name: `encurtador-api:${name}`
    })
    pool.on('error', (err) => {
        new Logger(`PgPool: ${name}`).error(`Erro em conexão ociosa: ${err.message}`)
    });
    return pool
}