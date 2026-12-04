import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { REPLICA_POOL } from '../src/database/database-router';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Primário + réplica (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('a réplica recusa escrita', async () => {
    const replica = app.get<Pool>(REPLICA_POOL);
    await expect(
      replica.query(
        "INSERT INTO links (code, target_url) VALUES ('rrrrrrr', 'https://x.example')",
      ),
    ).rejects.toThrow(/read-only transaction/);
  });

  it('o link criado no primário passa a ser lido da réplica', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/links')
      .send({ url: 'https://example.com/replicado' })
      .expect(201);
    const code = created.body.code as string;

    // Logo após a escrita, a leitura sempre funciona (no pior caso, via primário).
    const first = await request(app.getHttpServer())
      .get(`/api/links/${code}`)
      .expect(200);
    expect(['primary', 'replica']).toContain(first.headers['x-served-by']);

    // Em poucos instantes a réplica aplica o WAL e passa a responder sozinha.
    let servedBy = first.headers['x-served-by'];
    for (let i = 0; i < 50 && servedBy !== 'replica'; i++) {
      await sleep(100);
      const res = await request(app.getHttpServer()).get(`/api/links/${code}`);
      servedBy = res.headers['x-served-by'];
    }
    expect(servedBy).toBe('replica');
  });

  it('GET /api/health mostra os dois nós e seus papéis', async () => {
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.primary).toMatchObject({ status: 'up', inRecovery: false });
    expect(res.body.replica).toMatchObject({ status: 'up', inRecovery: true });
  });

  it('GET /api/health/replication lista a réplica em streaming', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health/replication')
      .expect(200);
    expect(res.body.primary.replicas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          application_name: 'replica1',
          state: 'streaming',
        }),
      ]),
    );
  });
});