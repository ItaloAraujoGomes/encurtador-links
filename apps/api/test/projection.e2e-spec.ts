import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Collection, MongoClient } from 'mongodb';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { LinkClickedEvent, LinkCreatedEvent } from '../src/events/link-event';
import { LinkStats, LinkStatsProjection } from '../src/stats/link-stats';
import { MONGO_CLIENT, linkStatsCollection } from '../src/stats/mongo';
import { TEST_MONGO_DATABASE } from './test-env';

function created(code: string, targetUrl: string): LinkCreatedEvent {
  return {
    eventId: randomUUID(),
    type: 'LinkCreated',
    code,
    occurredAt: '2026-11-26T10:00:00.000Z',
    shard: 'a',
    data: { targetUrl, createdAt: '2026-11-26T10:00:00.000Z' },
  };
}

function clicked(code: string, occurredAt: string): LinkClickedEvent {
  return {
    eventId: randomUUID(),
    type: 'LinkClicked',
    code,
    occurredAt,
    shard: 'a',
    data: { referrer: null },
  };
}

describe('Projeção de estatísticas no MongoDB (e2e)', () => {
  let app: INestApplication;
  let collection: Collection<LinkStats>;
  let projection: LinkStatsProjection;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    collection = linkStatsCollection(app.get<MongoClient>(MONGO_CLIENT), TEST_MONGO_DATABASE);
    projection = new LinkStatsProjection(collection);
  });

  beforeEach(async () => {
    await collection.deleteMany({});
  });

  afterAll(async () => {
    await app.close();
  });

  it('aplica criação e cliques e responde em GET /api/links/:code/stats', async () => {
    await projection.apply(created('stats01', 'https://example.com/stats'));
    await projection.apply(clicked('stats01', '2026-11-26T11:00:00.000Z'));
    await projection.apply(clicked('stats01', '2026-11-27T09:30:00.000Z'));

    const res = await request(app.getHttpServer()).get('/api/links/stats01/stats').expect(200);
    expect(res.body).toMatchObject({
      code: 'stats01',
      targetUrl: 'https://example.com/stats',
      clicks: 2,
      clicksByDay: { '2026-11-26': 1, '2026-11-27': 1 },
      lastClickAt: '2026-11-27T09:30:00.000Z',
    });
  });

  it('o mesmo evento aplicado duas vezes conta uma vez (idempotência)', async () => {
    const click = clicked('stats02', '2026-11-26T11:00:00.000Z');

    // Primeiro com o documento ainda inexistente (upsert), depois existente (E11000).
    expect(await projection.apply(click)).toBe('applied');
    expect(await projection.apply(click)).toBe('duplicate');
    expect(await projection.apply(created('stats02', 'https://example.com/dup'))).toBe('applied');
    expect(await projection.apply(click)).toBe('duplicate');

    const stats = await collection.findOne({ _id: 'stats02' });
    expect(stats?.clicks).toBe(1);
  });

  it('clique antes da criação dá o mesmo resultado (comutatividade)', async () => {
    const inOrder = [
      created('stats03', 'https://example.com/ordem'),
      clicked('stats03', '2026-11-26T11:00:00.000Z'),
    ];
    const reversed = [
      clicked('stats04', '2026-11-26T11:00:00.000Z'),
      created('stats04', 'https://example.com/ordem'),
    ];
    for (const event of inOrder) await projection.apply(event);
    for (const event of reversed) await projection.apply(event);

    const pick = (stats: LinkStats | null) => ({
      targetUrl: stats?.targetUrl,
      clicks: stats?.clicks,
      clicksByDay: stats?.clicksByDay,
      lastClickAt: stats?.lastClickAt,
    });
    expect(pick(await collection.findOne({ _id: 'stats04' }))).toEqual(
      pick(await collection.findOne({ _id: 'stats03' })),
    );
  });

  it('código sem estatísticas responde 404', async () => {
    await request(app.getHttpServer()).get('/api/links/zzzzzzz/stats').expect(404);
  });
});