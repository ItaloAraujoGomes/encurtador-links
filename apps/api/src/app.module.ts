import { Module } from "@nestjs/common";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { LinksModule } from "./links/links.module";
import { ShardsModule } from "./sharding/shards.module";

@Module({
    imports: [ConfigModule, DatabaseModule, HealthModule, LinksModule, ShardsModule]
})
export class AppModule {}