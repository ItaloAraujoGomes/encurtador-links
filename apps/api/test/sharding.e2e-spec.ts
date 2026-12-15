import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ShardRegistry } from '../src/sharding/shard-registry';

describe('Sharding (e2e)', () => {
  let app: INestApplication;
  let shards: ShardRegistry;
  const codes: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    shards = app.get(ShardRegistry);
    await Promise.all(shards.all().map((shard) => shard.primary.query('TRUNCATE links')));

    for (let i = 0; i < 40; i++) {
      const res = await request(app.getHttpServer())
        .post('/api/links')
        .send({ url: `https://example.com/shard/${i}` })
        .expect(201);
      codes.push(res.body.code as string);
    }
  });

  afterAll(async () => {
    await app.close();
  });

  it('cada link fica gravado só no shard que o anel indica', async () => {
    for (const code of codes) {
      const owner = shards.ownerOf(code).id;
      for (const shard of shards.all()) {
        const { rowCount } = await shard.primary.query(
          'SELECT 1 FROM links WHERE code = $1',
          [code],
        );
        expect(rowCount).toBe(shard.id === owner ? 1 : 0);
      }
    }
  });

  it('os links se espalham por todos os shards', async () => {
    const res = await request(app.getHttpServer()).get('/api/shards').expect(200);
    const counts: number[] = res.body.shards.map((shard: { links: number }) => shard.links);
    expect(counts).toHaveLength(shards.all().length);
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(codes.length);
  });

  it('GET /api/shards/locate/:code concorda com o roteador', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/shards/locate/${codes[0]}`)
      .expect(200);
    expect(res.body).toEqual({
      code: codes[0],
      shard: shards.ownerOf(codes[0]).id,
      previousShard: null,
    });
  });

  it('X-Served-By informa o shard e o nó', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/links/${codes[0]}`)
      .expect(200);
    expect(res.headers['x-served-by']).toBe(`${shards.ownerOf(codes[0]).id}/primary`);
  });

  it('GET /api/links junta os mais recentes de todos os shards, em ordem', async () => {
    const res = await request(app.getHttpServer()).get('/api/links?limit=5').expect(200);
    expect(res.body.items).toHaveLength(5);
    expect(res.body.unavailableShards).toEqual([]);
    const dates: number[] = res.body.items.map((item: { createdAt: string }) =>
      Date.parse(item.createdAt),
    );
    expect([...dates].sort((a, b) => b - a)).toEqual(dates);
  });

  it('GET /api/health mostra todos os shards', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(Object.keys(res.body.shards).sort()).toEqual(
      shards.all().map((shard) => shard.id).sort(),
    );
  });
});