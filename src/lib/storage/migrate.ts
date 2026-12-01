import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { withPostgresTransaction } from "@/lib/storage/postgres";

const MIGRATIONS = ["001_initial.sql"];

export async function runPostgresMigrations(): Promise<void> {
  await withPostgresTransaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(204851, 1)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    for (const version of MIGRATIONS) {
      const { rows } = await client.query<{ version: string }>(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [version]
      );
      if (rows.length > 0) continue;

      const migrationPath = path.join(process.cwd(), "src", "lib", "storage", "migrations", version);
      const sql = await fs.readFile(migrationPath, "utf8");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [version]);
      console.info(`[DisasterX] Applied PostgreSQL migration ${version}`);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runPostgresMigrations()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      console.error(
        "[DisasterX] PostgreSQL migration failed:",
        error instanceof Error ? error.message : "unknown error"
      );
      process.exit(1);
    });
}
