import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { REDIS_CLIENT } from '../src/cache/redis-client';
import { ShardRegistry } from '../src/sharding/shard-registry';
import { TEST_REDIS_URL } from './test-env';

describe('Cache Redis (e2e)', () => {
  let app: INestApplication;
  let redis: Redis;

  beforeAll(async () => {
    // Liga o cache ANTES de montar o app (a configuração é lida na subida).
    process.env.REDIS_URL = TEST_REDIS_URL;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    redis = app.get<Redis>(REDIS_CLIENT);
    await redis.flushdb();
    const shards = app.get(ShardRegistry);
    await Promise.all(shards.all().map((shard) => shard.primary.query('TRUNCATE links')));
  });

  afterAll(async () => {
    await app.close();
    process.env.REDIS_URL = '';
  });

  async function createLink(url: string): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/links').send({ url }).expect(201);
    return res.body.code as string;
  }

  it('a primeira leitura vem do shard e a segunda do cache', async () => {
    const code = await createLink('https://example.com/cache');

    const first = await request(app.getHttpServer()).get(`/api/links/${code}`).expect(200);
    const second = await request(app.getHttpServer()).get(`/api/links/${code}`).expect(200);

    expect(first.headers['x-served-by']).toMatch(/^[a-d]\/primary$/);
    expect(second.headers['x-served-by']).toBe('cache');
    expect(second.body.url).toBe('https://example.com/cache');
  });

  it('código inexistente fica em cache negativo', async () => {
    await request(app.getHttpServer()).get('/api/links/zzzzzzz').expect(404);
    const second = await request(app.getHttpServer()).get('/api/links/zzzzzzz').expect(404);
    expect(second.headers['x-served-by']).toBe('cache');
    expect(await redis.get('v1:link:zzzzzzz')).toBe('-');
  });

  it('grava o link com o TTL configurado, com jitter', async () => {
    const code = await createLink('https://example.com/ttl');
    await request(app.getHttpServer()).get(`/${code}`).expect(302);

    const ttl = await redis.ttl(`v1:link:${code}`);
    expect(ttl).toBeGreaterThanOrEqual(3240 - 2);
    expect(ttl).toBeLessThanOrEqual(3960);
  });
});