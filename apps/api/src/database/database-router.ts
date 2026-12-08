import { Logger } from '@nestjs/common'
import { Pool } from 'pg'
import { describeError } from './describe-error'

export type DbNode = 'primary' | 'replica'

export interface RoutedRead<T> {
    value: T | null
    node: DbNode
}

/**
 * Roteia as operações em UM shard entre o primário e a réplica (se houver).
 * 
 * - Escrita: sempre no primário.
 * - Leitura: tenta a réplica; se ela não tiver o dado (pode ser só lag)
 *   ou estiver fora do ar, repete a leitura no primário.
 */
export class DatabaseRouter {
    private readonly logger: Logger

    constructor(
        private readonly primary: Pool,
        private readonly replica: Pool | null = null,
        loggerContext = 'DatabaseRouter'
    ) {
        this.logger = new Logger(loggerContext)
    }

    write<T>(work: (pool: Pool) => Promise<T>): Promise<T> {
        return work(this.primary)
    }

    async read<T>(work: (pool: Pool) => Promise<T | null>): Promise<RoutedRead<T>> {
            if (this.replica) {
                try {
                const value = await work(this.replica)
                if (value !== null) return { value, node: 'replica' }
            } catch (err) {
                this.logger.warn(
                    `Leitura na réplica falhou (${describeError(err)}); usando o primário`
                )
            }
        }
        return { value: await work(this.primary), node: 'primary'}
    }
}