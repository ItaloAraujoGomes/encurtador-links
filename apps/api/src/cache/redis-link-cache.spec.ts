import { withJitter } from './redis-link-cache';

describe('withJitter', () => {
  it('fica entre 90% e 110% do TTL e nunca abaixo de 1', () => {
    for (let i = 0; i < 1_000; i++) {
      const ttl = withJitter(3600);
      expect(ttl).toBeGreaterThanOrEqual(3240);
      expect(ttl).toBeLessThanOrEqual(3960);
      expect(Number.isInteger(ttl)).toBe(true);
    }
    expect(withJitter(1)).toBe(1);
  });
});