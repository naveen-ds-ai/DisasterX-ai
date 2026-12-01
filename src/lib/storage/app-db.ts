import crypto from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import { getDb } from "@/lib/db";
import { getPostgresPool } from "@/lib/storage/postgres";
import { runPostgresMigrations } from "@/lib/storage/migrate";

type QueryValue = string | number | bigint | Uint8Array | null;

export interface AppStatement {
  get<T = Record<string, unknown>>(...params: QueryValue[]): T | undefined | Promise<T | undefined>;
  all<T = Record<string, unknown>>(...params: QueryValue[]): T[] | Promise<T[]>;
  run(...params: QueryValue[]): unknown | Promise<unknown>;
}

export interface AppDatabase {
  prepare(sql: string): AppStatement;
}

let postgresInitialization: Promise<void> | null = null;

function toPostgresPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createSqliteAdapter(): AppDatabase {
  const database = getDb();
  return {
    prepare(sql) {
      const statement = database.prepare(sql);
      return {
        get: (...params) => statement.get(...(params as SQLInputValue[])) as never,
        all: (...params) => statement.all(...(params as SQLInputValue[])) as never,
        run: (...params) => statement.run(...(params as SQLInputValue[])),
      };
    },
  };
}

async function seedPostgresDefaults(): Promise<void> {
  const pool = getPostgresPool();
  const now = new Date().toISOString();
  const adminEmail = (process.env.DISASTERX_ADMIN_EMAIL || "admin@disasterx.local").toLowerCase();
  const adminPassword = process.env.DISASTERX_ADMIN_PASSWORD;

  if (adminPassword && adminPassword.length >= 8) {
    const result = await pool.query("SELECT id FROM users WHERE email = $1", [adminEmail]);
    if (result.rows.length === 0) {
      const salt = crypto.randomBytes(16).toString("hex");
      const digest = crypto.scryptSync(adminPassword, salt, 64).toString("hex");
      await pool.query(
        `INSERT INTO users (id, email, name, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, 'admin', $5)
         ON CONFLICT (email) DO NOTHING`,
        [crypto.randomUUID(), adminEmail, "Mission Administrator", `scrypt:${salt}:${digest}`, now]
      );
    }
  }

  const resources = await pool.query("SELECT COUNT(*)::int AS count FROM resources");
  if (resources.rows[0]?.count === 0) {
    const sampleResources = [
      ["res-hosp-1", "Orbital Trauma & General Hospital (Sample)", "hospital", 13.0827, 80.2707, 420, 118, "operational", "Sector 4 Coastal Medical Corridor"],
      ["res-shelt-1", "North Basin Civic Emergency Shelter (Sample)", "shelter", 13.1067, 80.2892, 1200, 640, "operational", "Highland Transit Hub Block B"],
      ["res-resc-1", "SwiftWater Amphibious Unit Alpha (Sample)", "rescue_unit", 13.0604, 80.2496, 24, 16, "operational", "Central Dispatch Staging Pad"],
      ["res-heli-1", "Meridian Medevac Heliport H-02 (Sample)", "heliport", 13.0475, 80.209, 4, 3, "limited", "West Ridge Aviation Zone"],
      ["res-depot-1", "Relief Logistics & Power Depot (Sample)", "depot", 13.095, 80.221, 500, 380, "operational", "Inland Logistics Park"],
    ] as const;
    for (const [id, name, type, lat, lon, capacity, available, status, address] of sampleResources) {
      await pool.query(
        `INSERT INTO resources
          (id, name, resource_type, lat, lon, capacity, available_units, status, address, is_sample, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10)
         ON CONFLICT (id) DO NOTHING`,
        [id, name, type, lat, lon, capacity, available, status, address, now]
      );
    }
  }
}

async function initializePostgres(): Promise<void> {
  if (!postgresInitialization) {
    postgresInitialization = runPostgresMigrations()
      .then(seedPostgresDefaults)
      .catch((error: unknown) => {
        postgresInitialization = null;
        throw error;
      });
  }
  await postgresInitialization;
}

export async function getAppDb(): Promise<AppDatabase> {
  if (!process.env.DATABASE_URL) return createSqliteAdapter();

  await initializePostgres();
  const pool = getPostgresPool();
  return {
    prepare(sql) {
      const text = toPostgresPlaceholders(sql);
      return {
        get: async <T>(...params: QueryValue[]) => {
          const result = await pool.query(text, params);
          return result.rows[0] as T | undefined;
        },
        all: async <T>(...params: QueryValue[]) => {
          const result = await pool.query(text, params);
          return result.rows as T[];
        },
        run: async (...params: QueryValue[]) => pool.query(text, params),
      };
    },
  };
}
