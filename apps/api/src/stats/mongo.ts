import { Collection, MongoClient } from 'mongodb';
import * as os from 'node:os';
import { LINK_STATS_COLLECTION, LinkStats } from './link-stats';

export const MONGO_CLIENT = Symbol('MONGO_CLIENT');

/**
 * Cliente que falha rápido: sem servidor disponível, uma operação desiste em 2 s
 * (o padrão do driver é 30 s, tempo demais para uma requisição HTTP esperar).
 *
 * runtimeAdapters: sem isso o driver 7.9 carrega o módulo "os" com import() dinâmico,
 * que falha dentro do Jest; o driver engole o erro e manda o handshake sem o campo
 * "driver", e o servidor recusa a conexão. Entregar o "os" já carregado evita o import().
 */
export function createMongoClient(url: string, appName: string): MongoClient {
  return new MongoClient(url, {
    appName,
    serverSelectionTimeoutMS: 2_000,
    runtimeAdapters: { os },
  });
}

export function linkStatsCollection(client: MongoClient, database: string): Collection<LinkStats> {
  return client.db(database).collection<LinkStats>(LINK_STATS_COLLECTION);
}