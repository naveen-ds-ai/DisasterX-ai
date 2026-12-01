import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getDb, resetDbForTests } from "@/lib/db";
import { hashPassword } from "@/lib/security/auth";
import { resetRateLimitsForTests } from "@/lib/security/rate-limit";
import { GET as healthGet } from "@/app/api/health/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { GET as adminSettingsGet } from "@/app/api/admin/settings/route";
import { GET as supportGet, POST as supportPost } from "@/app/api/support/tickets/route";
import { GET as supportStatusGet } from "@/app/api/support/status/route";

describe("API Route Integration & RBAC", () => {
  beforeEach(() => {
    process.env.DISASTERX_SESSION_SECRET = "integration-test-secret-key-987654321";
    resetDbForTests(":memory:");
    resetRateLimitsForTests();
  });

  it("returns database health and honest inference mode on /api/health", async () => {
    const res = await healthGet();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      database: { connected: boolean };
      inferenceMode: string;
    };
    expect(body.status).toBe("healthy");
    expect(body.database.connected).toBe(true);
    expect(body.inferenceMode).toBe("DEMO_MODE");
  });

  it("blocks unauthenticated and non-admin access to /api/admin/settings", async () => {
    const unauthReq = new NextRequest("http://localhost:3000/api/admin/settings");
    const unauthRes = await adminSettingsGet(unauthReq);
    expect(unauthRes.status).toBe(401);

    // Register a standard user
    const regReq = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({
        name: "Standard Operator",
        email: "user@test.local",
        password: "UserPass123",
      }),
    });
    const regRes = await registerPost(regReq);
    expect(regRes.status).toBe(201);
    const sessionCookie = regRes.cookies.get("dx_session")?.value;
    expect(sessionCookie).toBeTruthy();

    const userAdminReq = new NextRequest("http://localhost:3000/api/admin/settings", {
      headers: { cookie: `dx_session=${sessionCookie}` },
    });
    const forbiddenRes = await adminSettingsGet(userAdminReq);
    expect(forbiddenRes.status).toBe(403);

    // Promote an admin user and verify 200
    const db = getDb();
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, 'admin', ?)"
    ).run("admin-1", "admin@test.local", "Admin", hashPassword("AdminPass123"), new Date().toISOString());

    const loginReq = new NextRequest("http://localhost:3000/api/auth/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: JSON.stringify({ email: "admin@test.local", password: "AdminPass123" }),
    });
    const loginRes = await loginPost(loginReq);
    expect(loginRes.status).toBe(200);
    const adminCookie = loginRes.cookies.get("dx_session")?.value;

    const adminReq = new NextRequest("http://localhost:3000/api/admin/settings", {
      headers: { cookie: `dx_session=${adminCookie}` },
    });
    const okRes = await adminSettingsGet(adminReq);
    expect(okRes.status).toBe(200);
  });

  it("creates support ticket with challenge check and protects lookup by email", async () => {
    const chRes = await supportGet();
    const chData = (await chRes.json()) as {
      challenge: { question: string; token: string };
    };
    const m = chData.challenge.question.match(/(\d+)\s*\+\s*(\d+)/);
    const answer = String(Number(m![1]) + Number(m![2]));

    const fd = new FormData();
    fd.append("userEmail", "reporter@agency.org");
    fd.append("subject", "Satellite tile timeout");
    fd.append("category", "Satellite and map integration");
    fd.append("message", "Sentinel STAC query timed out on coastal bounding box.");
    fd.append("website", "");
    fd.append("captchaChallenge", chData.challenge.token);
    fd.append("captchaAnswer", answer);

    const createReq = new NextRequest("http://localhost:3000/api/support/tickets", {
      method: "POST",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000",
      },
      body: fd,
    });
    const createRes = await supportPost(createReq);
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { ticketRef: string; status: string };
    expect(created.ticketRef).toMatch(/^DX-\d{4}-[A-F0-9]{6}$/);

    // Wrong email must fail lookup (prevents IDOR)
    const badLookup = await supportStatusGet(
      new NextRequest(
        `http://localhost:3000/api/support/status?ref=${created.ticketRef}&email=other@agency.org`
      )
    );
    expect(badLookup.status).toBe(404);

    // Matching email succeeds
    const goodLookup = await supportStatusGet(
      new NextRequest(
        `http://localhost:3000/api/support/status?ref=${created.ticketRef}&email=reporter@agency.org`
      )
    );
    expect(goodLookup.status).toBe(200);
  });
});
