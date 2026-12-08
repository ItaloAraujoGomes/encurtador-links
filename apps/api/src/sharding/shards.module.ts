import { Module } from '@nestjs/common'
import { ShardsController } from './shards.controller'

@Module({
    controllers: [ShardsController],
})
export class ShardsModule {}