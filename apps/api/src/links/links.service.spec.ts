import { CodeGenerator } from './code-generator';
import { Link, NewLink } from './link';
import { LinkLookup, LinksRepository, RecentLinks } from './links.repository';
import { LinksService, MAX_CODE_ATTEMPTS } from './links.service';

class InMemoryLinksRepository extends LinksRepository {
  readonly links = new Map<string, Link>();
  insertCalls = 0;

  async insert(link: NewLink): Promise<Link | null> {
    this.insertCalls++;
    if (this.links.has(link.code)) return null;
    const saved: Link = { ...link, createdAt: new Date() };
    this.links.set(link.code, saved);
    return saved;
  }

  async findByCode(code: string): Promise<LinkLookup> {
    return { link: this.links.get(code) ?? null, servedBy: 'memory' };
  }

  async findRecent(limit: number): Promise<RecentLinks> {
    const links = [...this.links.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
    return { links, unavailableShards: [] };
  }
}

class SequenceCodeGenerator extends CodeGenerator {
  constructor(private readonly codes: string[]) {
    super();
  }

  override generate(): string {
    const next = this.codes.shift();
    if (!next) throw new Error('acabaram os códigos do teste');
    return next;
  }
}

describe('LinksService', () => {
  it('cria um link com o código gerado', async () => {
    const repository = new InMemoryLinksRepository();
    const service = new LinksService(
      repository,
      new SequenceCodeGenerator(['aaaaaaa']),
    );

    const link = await service.create('https://example.com');

    expect(link.code).toBe('aaaaaaa');
    expect(link.targetUrl).toBe('https://example.com');
    expect(await service.resolve('aaaaaaa')).toEqual({
      link,
      servedBy: 'memory',
    });
  });

  it('tenta de novo quando o código colide', async () => {
    const repository = new InMemoryLinksRepository();
    await repository.insert({ code: 'aaaaaaa', targetUrl: 'https://old.example' });
    repository.insertCalls = 0;
    const service = new LinksService(
      repository,
      new SequenceCodeGenerator(['aaaaaaa', 'bbbbbbb']),
    );

    const link = await service.create('https://example.com');

    expect(link.code).toBe('bbbbbbb');
    expect(repository.insertCalls).toBe(2);
  });

  it(`desiste após ${MAX_CODE_ATTEMPTS} colisões seguidas`, async () => {
    const repository = new InMemoryLinksRepository();
    await repository.insert({ code: 'aaaaaaa', targetUrl: 'https://old.example' });
    const service = new LinksService(
      repository,
      new SequenceCodeGenerator(Array(MAX_CODE_ATTEMPTS).fill('aaaaaaa')),
    );

    await expect(service.create('https://example.com')).rejects.toThrow(
      'Não foi possível gerar um código único',
    );
  });

  it('devolve null para código inexistente', async () => {
    const service = new LinksService(
      new InMemoryLinksRepository(),
      new CodeGenerator(),
    );
    expect((await service.resolve('zzzzzzz')).link).toBeNull();
  });
});