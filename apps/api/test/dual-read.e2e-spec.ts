import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { LinksRepository } from '../src/links/links.repository';
import { HashRing } from '../src/sharding/hash-ring';
import { rebalance } from '../src/sharding/rebalancer';
import { ShardRegistry } from '../src/sharding/shard-registry';

const BEFORE = ['a', 'b', 'c'];
const AFTER = ['a', 'b', 'c', 'd'];

/** Primeiro código (determinístico) cujo dono passa de um shard antigo para "d". */
function codeMovingToD(prefix: string): { code: string; previousOwner: string } {
  const before = new HashRing(BEFORE);
  const after = new HashRing(AFTER);
  for (let i = 0; ; i++) {
    const code = `${prefix}${String(i).padStart(5, '0')}`;
    if (after.getNode(code) === 'd') {
      return { code, previousOwner: before.getNode(code) };
    }
  }
}

describe('Leitura dupla durante o rebalanceamento (e2e)', () => {
  let app: INestApplication;
  let shards: ShardRegistry;

  beforeAll(async () => {
    // Liga o modo de rebalanceamento ANTES de montar o app (a configuração é lida na subida).
    process.env.RING_PREVIOUS_SHARDS = BEFORE.join(',');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    shards = app.get(ShardRegistry);
    await Promise.all(shards.all().map((shard) => shard.primary.query('TRUNCATE links')));
  });

  afterAll(async () => {
    await app.close();
    process.env.RING_PREVIOUS_SHARDS = '';
  });

  it('encontra no dono anterior um link ainda não movido', async () => {
    const { code, previousOwner } = codeMovingToD('dr');
    await shards
      .get(previousOwner)
      .primary.query('INSERT INTO links (code, target_url) VALUES ($1, $2)', [
        code,
        'https://example.com/antigo',
      ]);

    const res = await request(app.getHttpServer()).get(`/${code}`).expect(302);

    expect(res.headers.location).toBe('https://example.com/antigo');
    expect(res.headers['x-served-by']).toBe(`${previousOwner}/primary (anel anterior)`);
  });

  it('não aceita criar um código que ainda existe no dono anterior', async () => {
    const { code, previousOwner } = codeMovingToD('dc');
    await shards
      .get(previousOwner)
      .primary.query('INSERT INTO links (code, target_url) VALUES ($1, $2)', [
        code,
        'https://example.com/existente',
      ]);

    const repository = app.get(LinksRepository);
    const created = await repository.insert({ code, targetUrl: 'https://example.com/novo' });

    expect(created).toBeNull();
  });

  it('depois de movido, o link é servido pelo shard novo', async () => {
    const { code } = codeMovingToD('dr');
    const pools = new Map(shards.all().map((shard) => [shard.id, shard.primary] as const));

    await rebalance({
      pools,
      from: new HashRing(BEFORE),
      to: new HashRing(AFTER),
      log: () => undefined,
    });

    const res = await request(app.getHttpServer()).get(`/${code}`).expect(302);
    expect(res.headers['x-served-by']).toBe('d/primary');
  });
});