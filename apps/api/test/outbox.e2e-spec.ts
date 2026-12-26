import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ClickRecorder } from '../src/events/click-recorder';
import { LinkEvent } from '../src/events/link-event';
import { relayShard } from '../src/events/outbox-relay';
import { LinksRepository } from '../src/links/links.repository';
import { ShardRegistry } from '../src/sharding/shard-registry';

interface OutboxRow {
  event_type: string;
  payload: Record<string, unknown>;
  published_at: Date | null;
}

describe('Outbox e relay (e2e)', () => {
  let app: INestApplication;
  let shards: ShardRegistry;
  let clicks: ClickRecorder;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    shards = app.get(ShardRegistry);
    clicks = app.get(ClickRecorder);
  });

  beforeEach(async () => {
    await Promise.all(shards.all().map((shard) => shard.primary.query('TRUNCATE links, outbox')));
  });

  afterAll(async () => {
    await app.close();
  });

  async function createLink(url: string): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/links').send({ url }).expect(201);
    return res.body.code as string;
  }

  async function outboxOf(code: string): Promise<OutboxRow[]> {
    const { rows } = await shards
      .ownerOf(code)
      .primary.query<OutboxRow>(
        'SELECT event_type, payload, published_at FROM outbox WHERE link_code = $1 ORDER BY id',
        [code],
      );
    return rows;
  }

  it('criar um link grava LinkCreated na outbox do shard dono', async () => {
    const code = await createLink('https://example.com/outbox');

    const rows = await outboxOf(code);
    expect(rows).toHaveLength(1);
    expect(rows[0].event_type).toBe('LinkCreated');
    expect(rows[0].payload.targetUrl).toBe('https://example.com/outbox');
    expect(rows[0].published_at).toBeNull();
  });

  it('código repetido não cria link nem evento', async () => {
    const code = 'outbox1';
    await shards
      .ownerOf(code)
      .primary.query('INSERT INTO links (code, target_url) VALUES ($1, $2)', [
        code,
        'https://example.com/existente',
      ]);

    const created = await app
      .get(LinksRepository)
      .insert({ code, targetUrl: 'https://example.com/novo' });

    expect(created).toBeNull();
    expect(await outboxOf(code)).toHaveLength(0);
  });

  it('o redirect grava LinkClicked com o referer', async () => {
    const code = await createLink('https://example.com/clique');
    await request(app.getHttpServer())
      .get(`/${code}`)
      .set('Referer', 'https://busca.example/')
      .expect(302);
    await clicks.flush();

    const rows = await outboxOf(code);
    expect(rows.map((row) => row.event_type)).toEqual(['LinkCreated', 'LinkClicked']);
    expect(rows[1].payload).toEqual({ referrer: 'https://busca.example/' });
  });

  it('o relay publica em ordem e marca; a passada seguinte não publica nada', async () => {
    const code = await createLink('https://example.com/relay');
    await request(app.getHttpServer()).get(`/${code}`).expect(302);
    await clicks.flush();

    const shard = shards.ownerOf(code);
    const published: LinkEvent[] = [];
    const publish = async (events: LinkEvent[]): Promise<void> => {
      published.push(...events);
    };

    expect(await relayShard(shard.primary, shard.id, publish)).toBe(2);
    expect(published.map((event) => event.type)).toEqual(['LinkCreated', 'LinkClicked']);
    expect(published.every((event) => event.code === code && event.shard === shard.id)).toBe(true);
    expect((await outboxOf(code)).every((row) => row.published_at !== null)).toBe(true);

    expect(await relayShard(shard.primary, shard.id, publish)).toBe(0);
  });

  it('se a publicação falha, nada é marcado e o lote volta na próxima passada', async () => {
    const code = await createLink('https://example.com/falha');
    const shard = shards.ownerOf(code);

    const failing = async (): Promise<void> => {
      throw new Error('broker fora do ar');
    };
    await expect(relayShard(shard.primary, shard.id, failing)).rejects.toThrow('broker fora do ar');
    expect((await outboxOf(code))[0].published_at).toBeNull();

    const published: LinkEvent[] = [];
    const count = await relayShard(shard.primary, shard.id, async (events) => {
      published.push(...events);
    });
    expect(count).toBe(1);
    expect(published[0].code).toBe(code);
  });
});