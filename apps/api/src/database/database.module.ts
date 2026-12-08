import { Global, Module } from '@nestjs/common';
import { ShardRegistry } from '../sharding/shard-registry';

@Global()
@Module({
  providers: [ShardRegistry],
  exports: [ShardRegistry],
})
export class DatabaseModule {}