import { Link, NewLink } from '../links/link';
import { LinkLookup, LinksRepository, RecentLinks } from '../links/links.repository';
import { CachingLinksRepository } from './caching-links.repository';
import { CacheLookup, LinkCache } from './link-cache';

const LINK: Link = {
  code: 'aaaaaaa',
  targetUrl: 'https://example.com',
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

class FakeRepository extends LinksRepository {
  findCalls = 0;
  links = new Map<string, Link>([[LINK.code, LINK]]);

  async insert(link: NewLink): Promise<Link | null> {
    const saved: Link = { ...link, createdAt: new Date() };
    this.links.set(link.code, saved);
    return saved;
  }

  async findByCode(code: string): Promise<LinkLookup> {
    this.findCalls++;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { link: this.links.get(code) ?? null, servedBy: 'a/primary' };
  }

  async findRecent(): Promise<RecentLinks> {
    return { links: [], unavailableShards: [] };
  }
}

class MemoryCache extends LinkCache {
  entries = new Map<string, Link | 'missing'>();
  broken = false;

  async get(code: string): Promise<CacheLookup> {
    if (this.broken) throw new Error('ECONNREFUSED');
    const entry = this.entries.get(code);
    if (entry === undefined) return { status: 'miss' };
    if (entry === 'missing') return { status: 'negative' };
    return { status: 'hit', link: entry };
  }

  async setLink(link: Link): Promise<void> {
    if (this.broken) throw new Error('ECONNREFUSED');
    this.entries.set(link.code, link);
  }

  async setMissing(code: string): Promise<void> {
    if (this.broken) throw new Error('ECONNREFUSED');
    this.entries.set(code, 'missing');
  }

  async invalidate(code: string): Promise<void> {
    if (this.broken) throw new Error('ECONNREFUSED');
    this.entries.delete(code);
  }
}

describe('CachingLinksRepository', () => {
  let inner: FakeRepository;
  let cache: MemoryCache;
  let repository: CachingLinksRepository;

  beforeEach(() => {
    inner = new FakeRepository();
    cache = new MemoryCache();
    repository = new CachingLinksRepository(inner, cache);
  });

  it('no miss, lê do repositório e grava no cache; depois responde do cache', async () => {
    expect(await repository.findByCode(LINK.code)).toEqual({ link: LINK, servedBy: 'a/primary' });
    expect(await repository.findByCode(LINK.code)).toEqual({ link: LINK, servedBy: 'cache' });
    expect(inner.findCalls).toBe(1);
  });

  it('guarda o "não existe" (cache negativo)', async () => {
    await repository.findByCode('zzzzzzz');
    const second = await repository.findByCode('zzzzzzz');
    expect(second).toEqual({ link: null, servedBy: 'cache' });
    expect(inner.findCalls).toBe(1);
  });

  it('criar um link apaga a entrada negativa do mesmo código', async () => {
    await repository.findByCode('bbbbbbb');
    expect(cache.entries.get('bbbbbbb')).toBe('missing');

    await repository.insert({ code: 'bbbbbbb', targetUrl: 'https://example.com/novo' });

    expect(cache.entries.has('bbbbbbb')).toBe(false);
    const lookup = await repository.findByCode('bbbbbbb');
    expect(lookup.link?.targetUrl).toBe('https://example.com/novo');
  });

  it('requisições simultâneas fazem uma consulta só (coalescência)', async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => repository.findByCode(LINK.code)),
    );
    expect(inner.findCalls).toBe(1);
    expect(results.filter((r) => r.servedBy === 'a/primary')).toHaveLength(1);
    expect(results.filter((r) => r.servedBy === 'a/primary (coalescido)')).toHaveLength(19);
  });

  it('com o cache fora do ar, continua respondendo pelo repositório', async () => {
    cache.broken = true;
    expect(await repository.findByCode(LINK.code)).toEqual({ link: LINK, servedBy: 'a/primary' });
    expect(await repository.insert({ code: 'ccccccc', targetUrl: 'https://x.example' })).not.toBeNull();
  });

  it('a listagem passa direto pelo repositório', async () => {
    expect(await repository.findRecent(5)).toEqual({ links: [], unavailableShards: [] });
  });
});