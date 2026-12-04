import { hash32 } from './hash';
import { HashRing } from './hash-ring';

function makeKeys(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `key-${i}`);
}

function countByNode(ring: HashRing, keys: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const key of keys) {
    const node = ring.getNode(key);
    counts.set(node, (counts.get(node) ?? 0) + 1);
  }
  return counts;
}

describe('hash32', () => {
  it('é determinístico', () => {
    expect(hash32('aZ09xYq')).toBe(hash32('aZ09xYq'));
  });

  it('devolve um inteiro sem sinal de 32 bits', () => {
    for (const key of makeKeys(1_000)) {
      const value = hash32(key);
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(2 ** 32);
    }
  });
});

describe('HashRing', () => {
  it('lança erro quando o anel está vazio', () => {
    expect(() => new HashRing().getNode('qualquer')).toThrow('anel vazio');
  });

  it('recusa número de nós virtuais inválido', () => {
    expect(() => new HashRing(['a'], 0)).toThrow('virtualNodes inválido');
  });

  it('com um nó só, todas as chaves vão para ele', () => {
    const ring = new HashRing(['a']);
    for (const key of makeKeys(100)) expect(ring.getNode(key)).toBe('a');
  });

  it('a ordem de cadastro dos nós não muda o dono das chaves', () => {
    const one = new HashRing(['a', 'b', 'c']);
    const other = new HashRing(['c', 'a', 'b']);
    for (const key of makeKeys(1_000)) {
      expect(other.getNode(key)).toBe(one.getNode(key));
    }
  });

  it('recusa nó duplicado', () => {
    const ring = new HashRing(['a']);
    expect(() => ring.addNode('a')).toThrow('nó já existe');
  });

  it('recusa remover nó inexistente', () => {
    const ring = new HashRing(['a']);
    expect(() => ring.removeNode('z')).toThrow('nó não existe');
  });

  it('distribui as chaves de forma aproximadamente equilibrada', () => {
    const ring = new HashRing(['a', 'b', 'c']);
    const keys = makeKeys(30_000);
    const counts = countByNode(ring, keys);
    for (const node of ['a', 'b', 'c']) {
      const share = (counts.get(node) ?? 0) / keys.length;
      expect(share).toBeGreaterThan(0.2);
      expect(share).toBeLessThan(0.47);
    }
  });

  it('as frações de posse do anel somam 1', () => {
    const ring = new HashRing(['a', 'b', 'c']);
    const total = [...ring.ownership().values()].reduce((sum, share) => sum + share, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  it('ao adicionar um nó, só se movem chaves PARA o nó novo', () => {
    const before = new HashRing(['a', 'b', 'c']);
    const after = new HashRing(['a', 'b', 'c', 'd']);
    const keys = makeKeys(20_000);
    let moved = 0;
    for (const key of keys) {
      const from = before.getNode(key);
      const to = after.getNode(key);
      if (from !== to) {
        moved++;
        expect(to).toBe('d');
      }
    }
    const fraction = moved / keys.length;
    expect(fraction).toBeGreaterThan(0.15);
    expect(fraction).toBeLessThan(0.35);
  });

  it('ao remover um nó, só se movem as chaves que eram dele', () => {
    const before = new HashRing(['a', 'b', 'c', 'd']);
    const after = new HashRing(['a', 'b', 'c', 'd']);
    after.removeNode('d');
    for (const key of makeKeys(20_000)) {
      const from = before.getNode(key);
      const to = after.getNode(key);
      if (from !== to) expect(from).toBe('d');
    }
  });

  it('hash % N, para comparação, move a maioria das chaves de 3 para 4 nós', () => {
    const keys = makeKeys(20_000);
    let moved = 0;
    for (const key of keys) {
      const value = hash32(key);
      if (value % 3 !== value % 4) moved++;
    }
    expect(moved / keys.length).toBeGreaterThan(0.6);
  });
});