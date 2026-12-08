import { describe, expect, it } from "vitest";
import { handleApi, reserveAnalysisRequest, type AppEnv } from "../src/api";
import type { AppRole } from "../src/auth";
import { SYNTHETIC_SAMPLES } from "../src/domain";

type FakeUser = {
  username: string;
  password_salt: string;
  password_hash: string;
  role: AppRole;
  status: "active" | "disabled";
  created_at: string;
};

type FakeEvent = { id: string; invoice_id: string | null; action: string; actor: string; reason: string; created_at: string };

class FakeD1 {
  users = new Map<string, FakeUser>();
  events: FakeEvent[] = [];
  attempts = new Map<string, number>();
  invoices = new Map<string, Record<string, unknown>>();
  requestLimits = new Map<string, { windowStart: number; requests: number }>();
  aiCalls = 0;

  prepare(sql: string) {
    return new FakeStatement(this, sql);
  }
}

class FakeStatement {
  values: unknown[] = [];
  constructor(private readonly db: FakeD1, private readonly sql: string) {}
  bind(...values: unknown[]) { this.values = values; return this; }

  async first<T>(): Promise<T | null> {
    const [first, second] = this.values;
    if (this.sql.includes("FROM users WHERE username = ?")) {
      const user = this.db.users.get(String(first));
      if (!user) return null;
      if (this.sql.startsWith("SELECT username, role FROM users")) return { username: user.username, role: user.role } as T;
      if (this.sql.startsWith("SELECT username, role, status FROM users")) return { username: user.username, role: user.role, status: user.status } as T;
      return { ...user } as T;
    }
    if (this.sql.includes("COUNT(*) AS count FROM users")) {
      if (this.sql.includes("username != ?")) {
        const excluding = String(first);
        return { count: [...this.db.users.values()].filter((user) => user.role === "admin" && user.status === "active" && user.username !== excluding).length } as T;
      }
      return { count: [...this.db.users.values()].filter((user) => user.role === "admin" && user.status === "active").length } as T;
    }
    if (this.sql.includes("FROM invoices WHERE id = ?")) return (this.db.invoices.get(String(first)) as T | undefined) ?? null;
    if (this.sql.includes("FROM auth_attempts WHERE username = ?")) {
      return { attempts: this.db.attempts.get(`${String(first)}:${String(second)}`) ?? 0 } as T;
    }
    if (this.sql.includes("SELECT calls FROM ai_usage")) return { calls: this.db.aiCalls } as T;
    return null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    if (this.sql.includes("FROM users ORDER BY")) {
      return { results: [...this.db.users.values()].map(({ username, role, status, created_at }) => ({ username, role, status, created_at })) as T[] };
    }
    if (this.sql.includes("FROM audit_events")) return { results: [...this.db.events].reverse() as T[] };
    if (this.sql.includes("FROM invoices ORDER BY")) return { results: [...this.db.invoices.values()] as T[] };
    return { results: [] };
  }

  async run(): Promise<{ meta: { changes: number } }> {
    const [a, b, c, d, e] = this.values;
    if (this.sql.startsWith("INSERT INTO users")) {
      const username = String(a);
      if (this.db.users.has(username)) throw new Error("UNIQUE constraint failed: users.username");
      this.db.users.set(username, {
        username,
        password_salt: String(b),
        password_hash: String(c),
        role: String(d) === "admin" && ![...this.db.users.values()].some((user) => user.role === "admin" && user.status === "active") ? "admin" : "employee",
        status: "active",
        created_at: String(e),
      });
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("INSERT INTO audit_events")) {
      this.db.events.push({ id: String(a), invoice_id: a === null ? null : String(b), action: String(c), actor: String(d), reason: String(e), created_at: String(this.values[5]) });
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("INSERT OR IGNORE INTO auth_attempts")) {
      const key = `${String(a)}:${String(b)}`;
      if (!this.db.attempts.has(key)) this.db.attempts.set(key, 0);
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("UPDATE auth_attempts")) {
      const key = `${String(a)}:${String(b)}`;
      this.db.attempts.set(key, (this.db.attempts.get(key) ?? 0) + 1);
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("DELETE FROM auth_attempts")) {
      this.db.attempts.delete(`${String(a)}:${String(b)}`);
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("UPDATE users SET role")) {
      const user = this.db.users.get(String(b));
      if (user) user.role = String(a) as AppRole;
      return { meta: { changes: user ? 1 : 0 } };
    }
    if (this.sql.startsWith("UPDATE invoices SET status")) {
      const analysis = this.sql.includes("fields_json");
      const invoiceId = analysis ? String(this.values[8]) : String(c);
      const invoice = this.db.invoices.get(invoiceId);
      if (invoice) invoice.status = String(a);
      return { meta: { changes: invoice ? 1 : 0 } };
    }
    if (this.sql.startsWith("UPDATE ai_usage SET calls")) {
      const limit = Number(b);
      if (this.db.aiCalls >= limit) return { meta: { changes: 0 } };
      this.db.aiCalls += 1;
      return { meta: { changes: 1 } };
    }
    if (this.sql.startsWith("INSERT INTO request_limits")) {
      const bucket = String(a);
      const windowStart = Number(b);
      const limit = Number(c);
      const current = this.db.requestLimits.get(bucket);
      if (!current || current.windowStart !== windowStart) {
        this.db.requestLimits.set(bucket, { windowStart, requests: 1 });
        return { meta: { changes: 1 } };
      }
      if (current.requests < limit) {
        current.requests += 1;
        return { meta: { changes: 1 } };
      }
      return { meta: { changes: 0 } };
    }
    return { meta: { changes: 0 } };
  }
}

function runtimeSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(40)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function request(path: string, method = "GET", body?: unknown, token?: string): Request {
  const headers = new Headers();
  if (body !== undefined) headers.set("content-type", "application/json");
  if (token) headers.set("authorization", `Bearer ${token}`);
  return new Request(`https://ledgerflow.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

function seedInvoice(db: FakeD1, id: string): void {
  db.invoices.set(id, {
    id,
    title: "Synthetic invoice",
    source_text: "Synthetic invoice source text",
    owner_role: "employee",
    status: "escalated",
    fields_json: "{}",
    confidence_json: "{}",
    exceptions_json: "[]",
    explanation: "Synthetic explanation",
    recommendation: "Escalate for manager review",
    trace_json: "[]",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });
}

describe("backend JWT roles", () => {
  it("bootstraps the first admin, restricts audit, and requires a new token after promotion", async () => {
    const env = { DB: new FakeD1(), JWT_SECRET: runtimeSecret(), ADMIN_BOOTSTRAP_SECRET: runtimeSecret() } as unknown as AppEnv;
    const adminResponse = await handleApi(request("/api/auth/register", "POST", { username: "root.reviewer", password: "a test password 123", bootstrapCode: env.ADMIN_BOOTSTRAP_SECRET }), env);
    const admin = await adminResponse.json() as { token: string; user: { role: string } };
    expect(adminResponse.status).toBe(200);
    expect(admin.user.role).toBe("admin");

    const employeeResponse = await handleApi(request("/api/auth/register", "POST", { username: "case.worker", password: "a second test password" }), env);
    const employee = await employeeResponse.json() as { token: string; user: { role: string } };
    expect(employee.user.role).toBe("employee");

    const denied = await handleApi(request("/api/audit", "GET", undefined, employee.token), env);
    expect(denied.status).toBe(403);

    const promoted = await handleApi(request("/api/users/case.worker/role", "PATCH", { role: "manager" }, admin.token), env);
    expect(promoted.status).toBe(200);
    const stale = await handleApi(request("/api/auth/me", "GET", undefined, employee.token), env);
    expect(stale.status).toBe(401);

    const loginResponse = await handleApi(request("/api/auth/login", "POST", { username: "case.worker", password: "a second test password" }), env);
    const manager = await loginResponse.json() as { token: string; user: { role: string } };
    expect(manager.user.role).toBe("manager");
    const audit = await handleApi(request("/api/audit", "GET", undefined, manager.token), env);
    expect(audit.status).toBe(200);
  });

  it("does not grant admin without a valid runtime bootstrap code", async () => {
    const env = { DB: new FakeD1(), JWT_SECRET: runtimeSecret(), ADMIN_BOOTSTRAP_SECRET: runtimeSecret() } as unknown as AppEnv;

    const missing = await handleApi(request("/api/auth/register", "POST", { username: "open.worker", password: "a sufficiently long password" }), env);
    const missingResult = await missing.json() as { user: { role: string } };
    expect(missing.status).toBe(200);
    expect(missingResult.user.role).toBe("employee");

    const invalid = await handleApi(request("/api/auth/register", "POST", { username: "wrong.code", password: "another long password", bootstrapCode: "wrong" }), env);
    expect(invalid.status).toBe(403);

    const valid = await handleApi(request("/api/auth/register", "POST", { username: "verified.admin", password: "a verified long password", bootstrapCode: env.ADMIN_BOOTSTRAP_SECRET }), env);
    const validResult = await valid.json() as { user: { role: string } };
    expect(valid.status).toBe(200);
    expect(validResult.user.role).toBe("admin");
  });

  it("denies employee decisions, requires an audit reason, and records manager/admin decisions", async () => {
    const db = new FakeD1();
    seedInvoice(db, "invoice-manager");
    seedInvoice(db, "invoice-admin");
    const env = { DB: db, JWT_SECRET: runtimeSecret(), ADMIN_BOOTSTRAP_SECRET: runtimeSecret() } as unknown as AppEnv;
    const adminResponse = await handleApi(request("/api/auth/register", "POST", { username: "audit.admin", password: "an audit admin password", bootstrapCode: env.ADMIN_BOOTSTRAP_SECRET }), env);
    const admin = await adminResponse.json() as { token: string };
    const employeeResponse = await handleApi(request("/api/auth/register", "POST", { username: "audit.worker", password: "an audit worker password" }), env);
    const employee = await employeeResponse.json() as { token: string };

    const denied = await handleApi(request("/api/invoices/invoice-manager/decision", "POST", { decision: "approve", reason: "Checked the documents" }, employee.token), env);
    expect(denied.status).toBe(403);

    const missingReason = await handleApi(request("/api/invoices/invoice-admin/decision", "POST", { decision: "approve", reason: "short" }, admin.token), env);
    expect(missingReason.status).toBe(400);

    await handleApi(request("/api/users/audit.worker/role", "PATCH", { role: "manager" }, admin.token), env);
    const managerLogin = await handleApi(request("/api/auth/login", "POST", { username: "audit.worker", password: "an audit worker password" }), env);
    const manager = await managerLogin.json() as { token: string };
    const managerDecision = await handleApi(request("/api/invoices/invoice-manager/decision", "POST", { decision: "approve", reason: "Vendor and purchase order verified." }, manager.token), env);
    expect(managerDecision.status).toBe(200);
    expect(db.invoices.get("invoice-manager")?.status).toBe("approved");
    expect(db.events.some((event) => event.action === "invoice.approved" && event.actor === "audit.worker" && event.reason === "Vendor and purchase order verified.")).toBe(true);

    const adminDecision = await handleApi(request("/api/invoices/invoice-admin/decision", "POST", { decision: "request_information", reason: "Confirm corrected tax detail." }, admin.token), env);
    expect(adminDecision.status).toBe(200);
    expect(db.invoices.get("invoice-admin")?.status).toBe("needs_information");
  });
});

describe("shared hosted AI rate caps", () => {
  it("limits each user and the shared global bucket per minute", async () => {
    const userDb = new FakeD1();
    const userEnv = { DB: userDb } as unknown as AppEnv;
    const windowStart = 180_000;
    expect(await reserveAnalysisRequest(userEnv, "reviewer.one", windowStart)).toBe(true);
    expect(await reserveAnalysisRequest(userEnv, "reviewer.one", windowStart + 1)).toBe(true);
    expect(await reserveAnalysisRequest(userEnv, "reviewer.one", windowStart + 2)).toBe(true);
    expect(await reserveAnalysisRequest(userEnv, "reviewer.one", windowStart + 3)).toBe(false);
    expect(await reserveAnalysisRequest(userEnv, "reviewer.one", windowStart + 60_000)).toBe(true);

    const globalDb = new FakeD1();
    const globalEnv = { DB: globalDb } as unknown as AppEnv;
    for (let index = 0; index < 8; index += 1) {
      expect(await reserveAnalysisRequest(globalEnv, `reviewer.${index}`, windowStart)).toBe(true);
    }
    expect(await reserveAnalysisRequest(globalEnv, "reviewer.last", windowStart)).toBe(false);

    const concurrentDb = new FakeD1();
    const concurrentEnv = { DB: concurrentDb } as unknown as AppEnv;
    const concurrent = await Promise.all(Array.from({ length: 12 }, (_, index) => reserveAnalysisRequest(concurrentEnv, `concurrent.${index}`, windowStart)));
    expect(concurrent.filter(Boolean)).toHaveLength(8);

    const sameUserDb = new FakeD1();
    const sameUserEnv = { DB: sameUserDb } as unknown as AppEnv;
    const sameUserConcurrent = await Promise.all(Array.from({ length: 10 }, () => reserveAnalysisRequest(sameUserEnv, "concurrent.same", windowStart)));
    expect(sameUserConcurrent.filter(Boolean)).toHaveLength(3);
  });

  it("rejects custom hosted intake and analyzes only an exact bundled sample", async () => {
    const db = new FakeD1();
    const secret = runtimeSecret();
    let aiCalls = 0;
    const env = {
      DB: db,
      JWT_SECRET: secret,
      ADMIN_BOOTSTRAP_SECRET: runtimeSecret(),
      hostedSyntheticOnly: true,
      AI: { modelId: "nvidia/nemotron-3.5-lightning-free", run: async () => {
        aiCalls += 1;
        if (aiCalls === 1) return { response: JSON.stringify({
          fields: { vendorName: "Oak & Ember Studio", vendorTaxId: "SYNTH-TAX-001", invoiceNumber: "OES-2026-1042", purchaseOrderNumber: "PO-4102", issueDate: "2026-11-02", dueDate: "2026-12-02", currency: "USD", subtotal: 520, taxAmount: 41.6, total: 561.6, bankLast4: "8421", description: "Quarterly design support" },
          confidence: { vendorName: 0.99, vendorTaxId: 0.99, invoiceNumber: 0.99, purchaseOrderNumber: 0.99, issueDate: 0.99, dueDate: 0.99, currency: 0.99, subtotal: 0.99, taxAmount: 0.99, total: 0.99 },
        }) };
        return { response: "The synthetic vendor and purchase order still require review." };
      } },
    } as unknown as AppEnv;
    const signup = await handleApi(request("/api/auth/register", "POST", { username: "hosted.worker", password: "a hosted demo password" }), env);
    const session = await signup.json() as { token: string };
    expect(signup.status).toBe(200);

    const intake = await handleApi(request("/api/invoices", "POST", { title: "Synthetic only", sourceText: "Synthetic non-sample invoice data for this route test." }, session.token), env);
    expect(intake.status).toBe(403);
    expect(db.invoices.size).toBe(0);

    db.invoices.set("not-a-built-in-sample", {
      id: "not-a-built-in-sample",
      title: "Synthetic test record",
      source_text: "Synthetic non-sample invoice data for this route test.",
      owner_role: "employee",
      status: "pending",
      fields_json: "{}",
      confidence_json: null,
      exceptions_json: "[]",
      explanation: null,
      recommendation: null,
      trace_json: "[]",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const analysis = await handleApi(request("/api/invoices/not-a-built-in-sample/analyze", "POST", undefined, session.token), env);
    expect(analysis.status).toBe(403);
    expect(aiCalls).toBe(0);

    const sample = SYNTHETIC_SAMPLES[0];
    db.invoices.set(sample.id, {
      id: sample.id,
      title: sample.title,
      source_text: sample.sourceText,
      owner_role: "employee",
      status: "pending",
      fields_json: null,
      confidence_json: null,
      exceptions_json: "[]",
      explanation: null,
      recommendation: null,
      trace_json: "[]",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const allowedSample = await handleApi(request(`/api/invoices/${sample.id}/analyze`, "POST", undefined, session.token), env);
    expect(allowedSample.status).toBe(200);
    expect(aiCalls).toBe(2);

    const secondSample = SYNTHETIC_SAMPLES[1];
    db.invoices.set(secondSample.id, {
      id: secondSample.id,
      title: secondSample.title,
      source_text: secondSample.sourceText,
      owner_role: "employee",
      status: "pending",
      fields_json: null,
      confidence_json: null,
      exceptions_json: "[]",
      explanation: null,
      recommendation: null,
      trace_json: "[]",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    env.AI!.run = async () => { throw new Error("synthetic provider error details must not leak"); };
    const failedSample = await handleApi(request(`/api/invoices/${secondSample.id}/analyze`, "POST", undefined, session.token), env);
    const failedBody = await failedSample.text();
    expect(failedSample.status).toBe(503);
    expect(failedBody).not.toContain("synthetic provider error details");

    const listed = await handleApi(request("/api/invoices", "GET", undefined, session.token), env);
    const visibleInvoices = await listed.json() as { invoices: Array<{ id: string }> };
    expect(visibleInvoices.invoices.map((invoice) => invoice.id)).toContain(sample.id);
    expect(visibleInvoices.invoices.map((invoice) => invoice.id)).not.toContain("not-a-built-in-sample");
  });
});
