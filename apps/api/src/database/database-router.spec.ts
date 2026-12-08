import { Pool } from 'pg';
import { DatabaseRouter } from './database-router';

// Os testes não precisam de um Pool de verdade: só da identidade de cada um,
// para saber em qual "nó" a função de trabalho foi chamada.
const primary = { name: 'primary' } as unknown as Pool;
const replica = { name: 'replica' } as unknown as Pool;

describe('DatabaseRouter', () => {
  const router = new DatabaseRouter(primary, replica);

  it('escritas vão sempre para o primário', async () => {
    const used: Pool[] = [];
    await router.write(async (pool) => used.push(pool));
    expect(used).toEqual([primary]);
  });

  it('leitura encontrada na réplica não toca o primário', async () => {
    const used: Pool[] = [];
    const result = await router.read(async (pool) => {
      used.push(pool);
      return 'valor';
    });
    expect(result).toEqual({ value: 'valor', node: 'replica' });
    expect(used).toEqual([replica]);
  });

  it('leitura vazia na réplica é repetida no primário (pode ser lag)', async () => {
    const result = await router.read(async (pool) =>
      pool === replica ? null : 'valor-do-primario',
    );
    expect(result).toEqual({ value: 'valor-do-primario', node: 'primary' });
  });

  it('erro na réplica cai para o primário', async () => {
    const result = await router.read(async (pool) => {
      if (pool === replica) throw new Error('connect ECONNREFUSED');
      return 'valor-do-primario';
    });
    expect(result).toEqual({ value: 'valor-do-primario', node: 'primary' });
  });

  it('se nem o primário tem o dado, devolve null vindo do primário', async () => {
    const result = await router.read(async () => null);
    expect(result).toEqual({ value: null, node: 'primary' });
  });

  it('sem réplica, a leitura vai direto ao primário', async () => {
    const withoutReplica = new DatabaseRouter(primary);
    const used: Pool[] = [];
    const result = await withoutReplica.read(async (pool) => {
      used.push(pool);
      return null;
    });
    expect(result).toEqual({ value: null, node: 'primary' });
    expect(used).toEqual([primary]);
  });
});