import { Pool, type PoolClient, type PoolConfig } from "pg";

let pool: Pool | null = null;

function getPoolConfig(): PoolConfig {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for PostgreSQL persistence.");
  }

  const configuredMax = Number(process.env.DISASTERX_DB_POOL_SIZE || 10);
  const max = Number.isInteger(configuredMax) && configuredMax > 0
    ? Math.min(configuredMax, 50)
    : 10;

  return {
    connectionString,
    max,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: true } : undefined,
  };
}

export function getPostgresPool(): Pool {
  if (!pool) pool = new Pool(getPoolConfig());
  return pool;
}

export async function checkPostgresHealth(): Promise<boolean> {
  try {
    await getPostgresPool().query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export async function withPostgresTransaction<T>(
  callback: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPostgresPool().connect();
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closePostgresPool(): Promise<void> {
  if (!pool) return;
  const currentPool = pool;
  pool = null;
  await currentPool.end();
}
