import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";

const nodeRequire = createRequire(import.meta.url);
function loadSqliteModule(): typeof import("node:sqlite") {
  if (typeof process.getBuiltinModule === "function") {
    const mod = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite") | undefined;
    if (mod) return mod;
  }
  return nodeRequire("node:sqlite") as typeof import("node:sqlite");
}

let dbInstance: DatabaseSyncType | null = null;
let currentDbPath: string | null = null;

function resolveDbPath(): string {
  return process.env.DISASTERX_DB_PATH || path.join(process.cwd(), "data", "disasterx.db");
}

function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function getDb(): DatabaseSyncType {
  const targetPath = resolveDbPath();
  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (targetPath !== ":memory:") {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const { DatabaseSync } = loadSqliteModule();
  const db = new DatabaseSync(targetPath);
  if (targetPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  initializeSchema(db);
  seedInitialData(db);

  dbInstance = db;
  currentDbPath = targetPath;
  return db;
}

export function resetDbForTests(customPath = ":memory:"): DatabaseSyncType {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during test reset
    }
    dbInstance = null;
    currentDbPath = null;
  }
  process.env.DISASTERX_DB_PATH = customPath;
  return getDb();
}

export function closeDb(): void {
  if (!dbInstance) return;
  try {
    dbInstance.close();
  } finally {
    dbInstance = null;
    currentDbPath = null;
  }
}

function initializeSchema(db: DatabaseSyncType): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user', 'analyst', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      csrf_token TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      user_agent TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS analysis_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK(source_type IN ('satellite', 'uav_image', 'uav_video')),
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_mime TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('LIVE_INFERENCE', 'DEMO_MODE')),
      status TEXT NOT NULL CHECK(status IN ('queued', 'processing', 'completed', 'failed')),
      metadata_json TEXT NOT NULL,
      georef_json TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      hitl_status TEXT NOT NULL CHECK(hitl_status IN ('pending_review', 'approved', 'rejected')),
      hitl_reviewer_id TEXT,
      hitl_notes TEXT,
      hitl_reviewed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_user_created ON analysis_jobs(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_hitl_status ON analysis_jobs(hitl_status);

    CREATE TABLE IF NOT EXISTS detections (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      frame_index INTEGER NOT NULL DEFAULT 0,
      timestamp_sec REAL NOT NULL DEFAULT 0,
      object_class TEXT NOT NULL,
      confidence REAL NOT NULL,
      bbox_json TEXT NOT NULL,
      lat REAL,
      lon REAL,
      altitude REAL,
      accuracy_status TEXT NOT NULL,
      accuracy_meters REAL,
      severity TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (job_id) REFERENCES analysis_jobs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_detections_job_class ON detections(job_id, object_class);
    CREATE INDEX IF NOT EXISTS idx_detections_coords ON detections(lat, lon);

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      step_order INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'running', 'completed', 'awaiting_approval', 'approved', 'rejected', 'error')),
      output_json TEXT NOT NULL,
      error_message TEXT,
      started_at TEXT NOT NULL,
      completed_at TEXT,
      FOREIGN KEY (job_id) REFERENCES analysis_jobs(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_agent_runs_job_step ON agent_runs(job_id, step_order);

    CREATE TABLE IF NOT EXISTS support_tickets (
      id TEXT PRIMARY KEY,
      ticket_ref TEXT NOT NULL UNIQUE,
      user_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      category TEXT NOT NULL,
      message TEXT NOT NULL,
      attachment_name TEXT,
      attachment_path TEXT,
      attachment_mime TEXT,
      attachment_size INTEGER,
      status TEXT NOT NULL CHECK(status IN ('OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED')),
      assigned_to TEXT,
      internal_notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tickets_ref ON support_tickets(ticket_ref);
    CREATE INDEX IF NOT EXISTS idx_tickets_status_created ON support_tickets(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tickets_email ON support_tickets(user_email);

    CREATE TABLE IF NOT EXISTS ticket_messages (
      id TEXT PRIMARY KEY,
      ticket_id TEXT NOT NULL,
      sender_type TEXT NOT NULL CHECK(sender_type IN ('user', 'admin', 'system')),
      sender_email TEXT NOT NULL,
      body TEXT NOT NULL,
      email_sent INTEGER NOT NULL DEFAULT 0,
      email_provider TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      resource_type TEXT NOT NULL CHECK(resource_type IN ('hospital', 'shelter', 'rescue_unit', 'heliport', 'depot')),
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      capacity INTEGER NOT NULL,
      available_units INTEGER NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('operational', 'limited', 'offline')),
      address TEXT NOT NULL,
      is_sample INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      is_secret INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT,
      actor_email TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details_json TEXT NOT NULL,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);
}

function seedInitialData(db: DatabaseSyncType): void {
  const now = new Date().toISOString();

  // Seed admin user only if DISASTERX_ADMIN_PASSWORD is explicitly configured in env
  const adminEmail = (process.env.DISASTERX_ADMIN_EMAIL || "admin@disasterx.local").toLowerCase();
  const adminPassword = process.env.DISASTERX_ADMIN_PASSWORD;
  if (adminPassword && adminPassword.length >= 8) {
    const existingAdmin = db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(adminEmail) as { id: string } | undefined;
    if (!existingAdmin) {
      db.prepare(
        "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)"
      ).run(crypto.randomUUID(), adminEmail, "Mission Administrator", hashPasswordSync(adminPassword), now);
    }
  }

  // Seed baseline emergency facilities marked explicitly as is_sample = 1
  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM resources").get() as { cnt: number };
  if (countRow.cnt === 0) {
    const sampleResources = [
      {
        id: "res-hosp-1",
        name: "Orbital Trauma & General Hospital (Sample)",
        resource_type: "hospital",
        lat: 13.0827,
        lon: 80.2707,
        capacity: 420,
        available_units: 118,
        status: "operational",
        address: "Sector 4 Coastal Medical Corridor",
      },
      {
        id: "res-shelt-1",
        name: "North Basin Civic Emergency Shelter (Sample)",
        resource_type: "shelter",
        lat: 13.1067,
        lon: 80.2892,
        capacity: 1200,
        available_units: 640,
        status: "operational",
        address: "Highland Transit Hub Block B",
      },
      {
        id: "res-resc-1",
        name: "SwiftWater Amphibious Unit Alpha (Sample)",
        resource_type: "rescue_unit",
        lat: 13.0604,
        lon: 80.2496,
        capacity: 24,
        available_units: 16,
        status: "operational",
        address: "Central Dispatch Staging Pad",
      },
      {
        id: "res-heli-1",
        name: "Meridian Medevac Heliport H-02 (Sample)",
        resource_type: "heliport",
        lat: 13.0475,
        lon: 80.209,
        capacity: 4,
        available_units: 3,
        status: "limited",
        address: "West Ridge Aviation Zone",
      },
      {
        id: "res-depot-1",
        name: "Relief Logistics & Power Depot (Sample)",
        resource_type: "depot",
        lat: 13.095,
        lon: 80.221,
        capacity: 500,
        available_units: 380,
        status: "operational",
        address: "Inland Logistics Park",
      },
    ];

    const stmt = db.prepare(
      `INSERT INTO resources (id, name, resource_type, lat, lon, capacity, available_units, status, address, is_sample, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    for (const r of sampleResources) {
      stmt.run(
        r.id,
        r.name,
        r.resource_type,
        r.lat,
        r.lon,
        r.capacity,
        r.available_units,
        r.status,
        r.address,
        now
      );
    }
  }
}
