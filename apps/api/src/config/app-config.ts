import { DEFAULT_VIRTUAL_NODES } from "../sharding/hash-ring";

export interface ShardConfig {
  id: string;
  primaryUrl: string;
  replicaUrl?: string
}

export interface AppConfig {
  port: number;
  publicBaseUrl: string;
  shards: ShardConfig[];
  ringVirtualNodes: number;
  /**
   * Shards do anel ANTERIOR, durante um rebalanceamento (RING_PREVIOUS_SHARDS).
   * null quando não há rebalanceamento em andamento.
   */
  previousShardIds: string[] | null;
  /** URL do Redis; null desliga o cache (REDIS_URL vazio). */
  redisUrl: string | null;
  /** Prefixo de todas as chaves do cache; trocar invalida tudo de uma vez. */
  cachePrefix: string;
  cacheTtlSeconds: number;
  cacheNegativeTtlSeconds: number;
  /** Brokers Kafka/Redpanda ("host:porta"), usados pelo relay e pelo projetor */
  kafkaBrokers: string[];
  eventsTopic: string;
  /** URL do MongoDB das estatísticas; null desliga as estatística (MONGO_URL vazio). */
  mongoUrl: string | null;
  mongoDatabase: string;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

const DEFAULT_SHARDS = [
  'a=postgres://encurtador:encurtador@localhost:5440/encurtador',
  'b=postgres://encurtador:encurtador@localhost:5441/encurtador',
  'c=postgres://encurtador:encurtador@localhost:5442/encurtador',
  'd=postgres://encurtador:encurtador@localhost:5443/encurtador',
].join(',')

const DEFAULT_REDIS_URL = 'redis://localhost:3110';
const DEFAULT_KAFKA_BROKERS = 'localhost:3120';
const DEFAULT_MONGO_URL = 'mongodb://localhost:3130';

const SHARD_ID_PATTERN = /^[a-z0-9-]+$/

function readPort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT inválida: "${raw}"`);
  }
  return port;
}

function readPositiveInteger(
  name: string,
  raw: string | undefined,
  fallback: number
): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} inválido: "${raw}"`)
  }
  return value
}

/** Ausente: usa o padrão. Presente mas vazio: desligado (null). */
function readOptionalUrl(raw: string | undefined, fallback: string): string | null {
  if (raw === undefined) return fallback;
  const value = raw.trim();
  return value === '' ? null : value
}

/** Lista separada por vírgulas, sem itens vazios. */
function readList(name: string, raw: string): string[] {
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '');
  if (items.length === 0) {
    throw new Error(`${name} está vazio`)
  }
  return items;
}

/** Lê uma lista no formato "id=url,id=url". A ordem não importa para o anel. */
export function parseShardList(raw: string): Map<string, string> {
  const result = new Map<string, string>();
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '')

  for (const entry of entries) {
    const separator = entry.indexOf('=');
    if (separator <= 0) {
      throw new Error(`entrada de shard inválida: "${entry}" (esperado id=url)`)
    }
    const id = entry.slice(0, separator).trim()
    const url = entry.slice(separator + 1).trim()
    if (!SHARD_ID_PATTERN.test(id)) {
      throw new Error(`id de shard inválido: "${id}" (use a-z, 0-9 e -)`)
    }
    if (url === '') {
      throw new Error(`shard "${id}" sem URL`)
    }
    if (result.has(id)) {
      throw new Error(`shard repetido: "${id}"`)
    }
    result.set(id, url)
  }
  return result
}

/** Lê RING_PREVIOUS_SHARDS ("a,b,c"). Todos precisam estar em SHARDS. */
function readPreviousShardIds(
  raw: string | undefined,
  known: Map<string, string>,
): string[] | null {
  if (raw === undefined || raw.trim() === '') return null
  const ids = raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '')
  for (const id of ids) {
    if (!known.has(id)) {
      throw new Error(`RING_PREVIOUS_SHARDS cita um shard que não está em SHARDS: "${id}"`)
    }
  }
  if (new Set(ids).size !== ids.length) {
    throw new Error('RING_PREVIOUS_SHARDS tem shard repetido')
  }
  return ids
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const primaries = parseShardList(env.SHARDS ?? DEFAULT_SHARDS);
  if (primaries.size === 0) {
    throw new Error('SHARDS está vazio: configure pelo menos um shard')
  }

  const replicas = parseShardList(env.SHARD_REPLICAS ?? '')
  for (const id of replicas.keys()) {
    if (!primaries.has(id)) {
      throw new Error(`SHARD_REPLICAS cita um shard que não está em SHARDS: "${id}"`)
    }
  }

  return {
    port: readPort(env.PORT, 3100),
    publicBaseUrl: (env.PUBLIC_BASE_URL ?? 'http://localhost:3100').replace(
      /\/+$/,
      ''
    ),
    shards: [...primaries].map(([id, primaryUrl]) => ({
      id,
      primaryUrl,
      replicaUrl: replicas.get(id)
    })),
    ringVirtualNodes: readPositiveInteger(
      'RING_VIRTUAL_NODES',
      env.RING_VIRTUAL_NODES,
      DEFAULT_VIRTUAL_NODES,
    ),
    previousShardIds: readPreviousShardIds(env.RING_PREVIOUS_SHARDS, primaries),
    redisUrl: readOptionalUrl(env.REDIS_URL, DEFAULT_REDIS_URL),
    cachePrefix: env.CACHE_PREFIX?.trim() || 'v1',
    cacheTtlSeconds: readPositiveInteger('CACHE_TTL_SECONDS', env.CACHE_TTL_SECONDS, 3600),
    cacheNegativeTtlSeconds: readPositiveInteger(
      'CACHE_NEGATIVE_TTL_SECONDS',
      env.CACHE_NEGATIVE_TTL_SECONDS,
      30
    ),
    kafkaBrokers: readList('KAFKA_BROKERS', env.KAFKA_BROKERS ?? DEFAULT_KAFKA_BROKERS),
    eventsTopic: env.EVENTS_TOPIC?.trim() || 'link-events',
    mongoUrl: readOptionalUrl(env.MONGO_URL, DEFAULT_MONGO_URL),
    mongoDatabase: env.MONGO_DATABASE?.trim() || 'encurtador'
  }
}