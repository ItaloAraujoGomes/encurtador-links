import { loadConfig, parseShardList } from './app-config';

describe('parseShardList', () => {
  it('lê pares id=url separados por vírgula', () => {
    const shards = parseShardList('a=postgres://h1/db, b=postgres://h2/db');
    expect([...shards]).toEqual([
      ['a', 'postgres://h1/db'],
      ['b', 'postgres://h2/db'],
    ]);
  });

  it('mantém o "=" que aparece dentro da URL', () => {
    expect(parseShardList('a=postgres://h/db?sslmode=disable').get('a')).toBe(
      'postgres://h/db?sslmode=disable',
    );
  });

  it('lista vazia vira mapa vazio', () => {
    expect(parseShardList('').size).toBe(0);
  });

  it.each([
    ['sem "="', 'postgres://h/db', 'esperado id=url'],
    ['com id inválido', 'A=postgres://h/db', 'id de shard inválido'],
    ['repetida', 'a=postgres://h1/db,a=postgres://h2/db', 'shard repetido'],
  ])('recusa entrada %s', (_case, raw, message) => {
    expect(() => parseShardList(raw)).toThrow(message);
  });
});

describe('loadConfig', () => {
  it('sem variáveis, usa os três shards locais', () => {
    const config = loadConfig({});
    expect(config.shards.map((shard) => shard.id)).toEqual(['a', 'b', 'c']);
    expect(config.shards[1].primaryUrl).toContain('localhost:5441');
    expect(config.ringVirtualNodes).toBe(128);
  });

  it('associa a réplica ao shard certo', () => {
    const config = loadConfig({
      SHARDS: 'a=postgres://p/db',
      SHARD_REPLICAS: 'a=postgres://r/db',
    });
    expect(config.shards).toEqual([
      { id: 'a', primaryUrl: 'postgres://p/db', replicaUrl: 'postgres://r/db' },
    ]);
  });

  it('recusa réplica de shard inexistente', () => {
    expect(() =>
      loadConfig({ SHARDS: 'a=postgres://p/db', SHARD_REPLICAS: 'z=postgres://r/db' }),
    ).toThrow('SHARD_REPLICAS');
  });
});