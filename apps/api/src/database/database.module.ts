import {
  Global,
  Inject,
  Logger,
  Module,
  OnApplicationShutdown,
} from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { DatabaseRouter, PRIMARY_POOL, REPLICA_POOL } from './database-router';

function createPool(name: string, connectionString: string): Pool {
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 2_000,
    idleTimeoutMillis: 30_000,
    application_name: `encurtador-api:${name}`
  })
  pool.on('error', (err) => {
    new Logger(`PgPool:${name}`).error(`Erro em conexão ociosa: ${err.message}`)
  })
  return pool
}

@Global()
@Module({
  providers: [
      {
        provide: PRIMARY_POOL,
        inject: [APP_CONFIG],
        useFactory: (config: AppConfig) => 
          createPool('primary', config.databasePrimaryUrl)
      },
      {
        provide: REPLICA_POOL,
        inject: [APP_CONFIG],
        useFactory: (config: AppConfig) =>
          createPool('replica', config.databaseReplicaUrl)
      },
      DatabaseRouter
  ],
  exports: [PRIMARY_POOL, REPLICA_POOL, DatabaseRouter],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(
    @Inject(PRIMARY_POOL) private readonly primary: Pool,
    @Inject(REPLICA_POOL) private readonly replica: Pool,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.all([this.primary.end(), this.replica.end()])
  }
}