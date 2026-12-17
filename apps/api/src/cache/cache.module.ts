import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common'
import { Redis } from 'ioredis'
import { APP_CONFIG, AppConfig } from '../config/app-config'
import { LinkCache, NoopLinkCache } from './link-cache'
import { createRedisClient, REDIS_CLIENT } from './redis-client'
import { RedisLinkCache } from './redis-link-cache'

@Global()
@Module({
    providers: [
        {
            provide: REDIS_CLIENT,
            inject: [APP_CONFIG],
            useFactory: async (config: AppConfig): Promise<Redis | null> =>
                config.redisUrl ? createRedisClient(config.redisUrl) : null
        },
        {
            provide: LinkCache,
            inject: [REDIS_CLIENT, APP_CONFIG],
            useFactory: (redis: Redis | null, config: AppConfig): LinkCache => 
                redis
                    ? new RedisLinkCache(redis, {
                        prefix: config.cachePrefix,
                        ttlSeconds: config.cacheTtlSeconds,
                        negativeTtlSeconds: config.cacheNegativeTtlSeconds,
                    })
                : new NoopLinkCache()
        }
    ],
    exports: [REDIS_CLIENT, LinkCache]
})
export class CacheModule implements OnApplicationShutdown {
    constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis | null) {}

    async onApplicationShutdown(): Promise<void> {
        if (this.redis) await this.redis.quit()
    }
}