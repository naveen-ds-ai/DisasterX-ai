import { getDb, closeDb } from "@/lib/db";
import { closePostgresPool, getPostgresPool, withPostgresTransaction } from "@/lib/storage/postgres";
import { runPostgresMigrations } from "@/lib/storage/migrate";

const TABLES = [
  "users",
  "sessions",
  "analysis_jobs",
  "detections",
  "agent_runs",
  "support_tickets",
  "ticket_messages",
  "resources",
  "system_settings",
  "audit_logs",
] as const;

async function importSqliteData(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error("Set DATABASE_URL to the target PostgreSQL database before importing.");
  }

  const sqlite = getDb();
  getPostgresPool();
  await runPostgresMigrations();

  for (const table of TABLES) {
    const rows = sqlite.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
    if (rows.length === 0) continue;

    await withPostgresTransaction(async (client) => {
      for (const row of rows) {
        const columns = Object.keys(row);
        const values = columns.map((column) => row[column]);
        const placeholders = values.map((_, index) => `$${index + 1}`);
        const columnSql = columns.map((column) => `"${column}"`).join(", ");
        await client.query(
          `INSERT INTO "${table}" (${columnSql}) VALUES (${placeholders.join(", ")}) ON CONFLICT DO NOTHING`,
          values
        );
      }
    });
    console.info(`[DisasterX] Imported ${rows.length} row(s) from ${table}`);
  }
}

importSqliteData()
  .catch((error: unknown) => {
    console.error(
      "[DisasterX] SQLite import failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    closeDb();
    await closePostgresPool();
  });
