import { Module } from "@nestjs/common";
import { CacheModule } from "./cache/cache.module";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { LinksModule } from "./links/links.module";
import { ShardsModule } from "./sharding/shards.module";
import { StatsModule } from "./stats/stats.module";

@Module({
    imports: [
        ConfigModule, 
        DatabaseModule,
        CacheModule, 
        HealthModule, 
        LinksModule, 
        ShardsModule,
        StatsModule
    ]
})
export class AppModule {}