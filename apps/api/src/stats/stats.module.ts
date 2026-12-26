import { Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { MongoClient } from 'mongodb';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { MONGO_CLIENT, createMongoClient } from './mongo';
import { StatsController } from './stats.controller';

@Module({
    controllers: [StatsController],
    providers: [
        {
            provide: MONGO_CLIENT,
            inject: [APP_CONFIG],
            useFactory: (config: AppConfig): MongoClient | null => 
                config.mongoUrl ?createMongoClient(config.mongoUrl, 'encurtador-api') : null,
        }
    ],
    exports: [MONGO_CLIENT]
})
export class StatsModule implements OnApplicationShutdown {
    constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient | null) {}

    async onApplicationShutdown(): Promise<void> {
        if (this.client) await this.client.close()
    }
}