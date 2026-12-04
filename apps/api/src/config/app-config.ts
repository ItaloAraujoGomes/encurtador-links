export interface AppConfig {
  port: number;
  databasePrimaryUrl: string
  databaseReplicaUrl: string
  publicBaseUrl: string
}

export const APP_CONFIG = Symbol('APP_CONFIG');

function readPort(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT inválida: "${raw}"`);
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    port: readPort(env.PORT, 3100),
    databasePrimaryUrl:
      env.DATABASE_PRIMARY_URL ??
      'postgres://encurtador:encurtador@localhost:5440/encurtador',
    databaseReplicaUrl:
      env.DATABASE_REPLICA_URL ??
      'postgres://encurtador:encurtador@localhost:5441/encurtador',
    publicBaseUrl: (env.PUBLIC_BASE_URL ?? 'http://localhost:3100').replace(
      /\/+$/,
      ''
    )
  };
}