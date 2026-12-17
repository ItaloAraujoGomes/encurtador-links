import { Logger } from '@nestjs/common'
import { Redis } from 'ioredis'
import { describeError } from '../database/describe-error'

export const REDIS_CLIENT = Symbol('REDIS_CLIENT')

/**
 * Cria o cliente Redis configurado para falhar rápido: se o Redis cair,
 * os comandos dão erro na hora (e a aplicação segue sem cache) em vez de
 * ficarem numa fila esperando a reconexão.
 */
export async function createRedisClient(url: string): Promise<Redis> {
    const logger = new Logger('Redis');
    const redis = new Redis(url, {
        lazyConnect: true,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 2_000,
    });
    redis.on('error', (err) => {
        logger.warn(`Redis indisponível: ${describeError(err)}`)
    });
    try {
        await redis.connect()
    } catch (err) {
        // A API sobe mesmo assim; o cliente continua tentando reconectar sozinho.
        logger.warn(`Redis não conectou na subida: ${describeError(err)}`)
    }
    return redis
}