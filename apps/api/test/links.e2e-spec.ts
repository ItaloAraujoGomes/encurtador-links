import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ShardRegistry } from '../src/sharding/shard-registry';

describe('Links (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const shards = app.get(ShardRegistry);
    await Promise.all(shards.all().map((shard) => shard.primary.query('TRUNCATE links')));
  });

  afterAll(async () => {
    await app.close();
  });

  async function createLink(url: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/links')
      .send({ url })
      .expect(201);
    return res.body.code as string;
  }

  it('POST /api/links cria o link e devolve 201', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/links')
      .send({ url: 'https://example.com/artigo?id=42' })
      .expect(201);

    expect(res.body).toEqual({
      code: expect.stringMatching(/^[0-9A-Za-z]{7}$/),
      url: 'https://example.com/artigo?id=42',
      shortUrl: `http://localhost:3100/${res.body.code}`,
      createdAt: expect.any(String),
    });
  });

  it.each([
    ['sem url', {}],
    ['url inválida', { url: 'isso não é url' }],
    ['protocolo não permitido', { url: 'ftp://example.com/arquivo' }],
    ['campo desconhecido', { url: 'https://example.com', admin: true }],
  ])('POST /api/links devolve 400: %s', async (_caso, body) => {
    await request(app.getHttpServer()).post('/api/links').send(body).expect(400);
  });

  it('GET /:code redireciona com 302 para a URL original', async () => {
    const code = await createLink('https://example.com/destino');

    const res = await request(app.getHttpServer()).get(`/${code}`).expect(302);

    expect(res.headers.location).toBe('https://example.com/destino');
  });

  it('GET /api/links/:code devolve os dados do link', async () => {
    const code = await createLink('https://example.com/dados');

    const res = await request(app.getHttpServer())
      .get(`/api/links/${code}`)
      .expect(200);

    expect(res.body.url).toBe('https://example.com/dados');
  });

  it('GET /:code devolve 404 para código inexistente', async () => {
    await request(app.getHttpServer()).get('/zzzzzzz').expect(404);
  });

  it('GET /:code devolve 404 para código em formato inválido', async () => {
    await request(app.getHttpServer()).get('/favicon.ico').expect(404);
  });

  it('GET /api/health continua respondendo', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .expect(200);
    expect(res.body.status).toBe('ok');
  });
});