import { Inject, Injectable, Logger } from '@nestjs/common'
import { Pool } from 'pg'
import { describeError } from './describe-error'

export const PRIMARY_POOL = Symbol('PRIMARY_POOL')
export const REPLICA_POOL = Symbol('REPLICA_POOL')

export type DbNode = 'primary' | 'replica'

export interface RoutedRead<T> {
    value: T | null
    node: DbNode
}

/**
 * Decide em qual nó do Postgres cada operação roda.
 * 
 * - Escrita: sempre no primário (a réplica é somente leitura).
 * - Leitura: tenta a réplica; se ela não tiver o dado (pode ser só lag)
 *   ou estiver fora do ar, repete a leitura no primário.
 */
@Injectable()
export class DatabaseRouter {
    private readonly logger = new Logger(DatabaseRouter.name)

    constructor(
        @Inject(PRIMARY_POOL) private readonly primary: Pool,
        @Inject(REPLICA_POOL) private readonly replica: Pool,
    ) {}

    write<T>(work: (pool: Pool) => Promise<T>): Promise<T> {
        return work(this.primary)
    }

    async read<T>(work: (pool: Pool) => Promise<T | null>): Promise<RoutedRead<T>> {
        try {
            const value = await work(this.replica)
            if (value !== null) return { value, node: 'replica' }
        } catch (err) {
            this.logger.warn(
                `Leitura na réplica falhou (${describeError(err)}); usando o primário`
            )
        }
        return { value: await work(this.primary), node: 'primary'}
    }
}