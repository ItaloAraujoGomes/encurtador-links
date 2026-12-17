import { loadConfig } from './app-config';

describe('loadConfig: cache', () => {
  it('sem variáveis, usa o Redis local e os tempos padrão', () => {
    const config = loadConfig({});
    expect(config.redisUrl).toBe('redis://localhost:3110');
    expect(config.cachePrefix).toBe('v1');
    expect(config.cacheTtlSeconds).toBe(3600);
    expect(config.cacheNegativeTtlSeconds).toBe(30);
  });

  it('REDIS_URL vazio desliga o cache', () => {
    expect(loadConfig({ REDIS_URL: '' }).redisUrl).toBeNull();
  });

  it('recusa TTL inválido', () => {
    expect(() => loadConfig({ CACHE_TTL_SECONDS: '0' })).toThrow('CACHE_TTL_SECONDS');
  });
});