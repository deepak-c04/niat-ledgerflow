import "./style.css";
import {
  countInvoices,
  keyFieldsConfidence,
  keyLabel,
  type AuditEvent,
  type DemoRole,
  type InvoiceFields,
  type InvoiceRecord,
  type TraceStep,
} from "./domain";

interface AppHealth {
  ok: boolean;
  aiConfigured: boolean;
  authConfigured: boolean;
  adminBootstrapConfigured: boolean;
  model: string;
  aiProvider: string;
  databaseProvider: string;
  hostedSyntheticOnly: boolean;
  customIntakeAllowed: boolean;
  dailySafetyLimit: number;
  callsRemaining: number;
}

interface ApiError extends Error {
  trace?: TraceStep[];
}

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App container is missing.");

const state: {
  invoices: InvoiceRecord[];
  events: AuditEvent[];
  users: Array<{ username: string; role: DemoRole; status: string; created_at: string }>;
  health: AppHealth | null;
  selectedId: string | null;
  token: string | null;
  user: { username: string; role: DemoRole } | null;
  role: DemoRole;
  filter: "all" | "pending" | "escalated" | "processed";
  view: "queue" | "audit" | "users";
  authMode: "login" | "register";
  newIntakeOpen: boolean;
  busy: boolean;
  error: string | null;
  failedTrace: TraceStep[] | null;
} = {
  invoices: [],
  events: [],
  users: [],
  health: null,
  selectedId: null,
  token: sessionStorage.getItem("ledgerflow-token"),
  user: null,
  role: "employee",
  filter: "all",
  view: "queue",
  authMode: "login",
  newIntakeOpen: false,
  busy: false,
  error: null,
  failedTrace: null,
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

function formatMoney(value: number | null, currency: string | null): string {
  if (value === null) return "Not extracted";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(value);
  } catch {
    return `${currency ?? ""} ${value.toFixed(2)}`.trim();
  }
}

function formatDate(value: string | null): string {
  if (!value) return "Not extracted";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function titleCase(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (state.token) headers.set("authorization", `Bearer ${state.token}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) {
    const error = new Error(typeof payload.error === "string" ? payload.error : `Request failed (${response.status}).`) as ApiError;
    error.trace = Array.isArray(payload.trace) ? payload.trace as TraceStep[] : undefined;
    throw error;
  }
  return payload as T;
}

function statusLabel(status: InvoiceRecord["status"]): string {
  const labels: Record<InvoiceRecord["status"], string> = {
    pending: "Pending",
    processed: "Processed",
    escalated: "Escalated",
    approved: "Approved",
    rejected: "Rejected",
    needs_information: "Info requested",
  };
  return labels[status];
}

function statusClass(status: InvoiceRecord["status"]): string {
  if (status === "approved" || status === "processed") return "status-good";
  if (status === "escalated" || status === "needs_information" || status === "rejected") return "status-alert";
  return "status-pending";
}

function stats() {
  return countInvoices(state.invoices);
}

function filteredInvoices(): InvoiceRecord[] {
  if (state.filter === "pending") return state.invoices.filter((invoice) => invoice.status === "pending");
  if (state.filter === "escalated") return state.invoices.filter((invoice) => invoice.status === "escalated" || invoice.status === "needs_information");
  if (state.filter === "processed") return state.invoices.filter((invoice) => invoice.status === "processed" || invoice.status === "approved" || invoice.status === "rejected");
  return state.invoices;
}

function moneyField(label: string, value: number | null, currency: string | null, meta?: string): string {
  return `<div class="field-card"><span class="field-label">${escapeHtml(label)}</span><strong>${escapeHtml(formatMoney(value, currency))}</strong>${meta ? `<small>${escapeHtml(meta)}</small>` : ""}</div>`;
}

function textField(label: string, value: string | null, confidence?: number): string {
  const percentage = confidence === undefined ? null : `${Math.round(confidence * 100)}% confidence`;
  return `<div class="field-card"><span class="field-label">${escapeHtml(label)}</span><strong>${escapeHtml(value || "Not extracted")}</strong>${percentage ? `<small>${escapeHtml(percentage)}</small>` : ""}</div>`;
}

function renderFields(invoice: InvoiceRecord): string {
  const fields = invoice.fields;
  if (!fields) return `<div class="empty-fields"><span class="sparkle">✦</span><strong>Fields appear here after extraction</strong><p>LedgerFlow sends the synthetic invoice text to ${escapeHtml(state.health?.aiProvider ?? "the configured model")}, then checks the returned values.</p></div>`;
  const conf = invoice.confidence;
  const confidence = (key: keyof InvoiceFields) => conf[key];
  return `<div class="fields-grid">
    ${textField("Supplier", fields.vendorName, confidence("vendorName"))}
    ${textField("Invoice number", fields.invoiceNumber, confidence("invoiceNumber"))}
    ${textField("Purchase order", fields.purchaseOrderNumber, confidence("purchaseOrderNumber"))}
    ${textField("Supplier tax ID", fields.vendorTaxId, confidence("vendorTaxId"))}
    ${textField("Issue date", formatDate(fields.issueDate), confidence("issueDate"))}
    ${textField("Due date", formatDate(fields.dueDate), confidence("dueDate"))}
    ${moneyField("Subtotal", fields.subtotal, fields.currency, `${Math.round((confidence("subtotal") ?? 0.5) * 100)}% confidence`)}
    ${moneyField("Tax", fields.taxAmount, fields.currency, `${Math.round((confidence("taxAmount") ?? 0.5) * 100)}% confidence`)}
    ${moneyField("Invoice total", fields.total, fields.currency, `${Math.round((confidence("total") ?? 0.5) * 100)}% confidence`)}
    ${textField("Bank ending", fields.bankLast4 ? `•••• ${fields.bankLast4}` : null, confidence("bankLast4"))}
  </div>`;
}

function renderExceptions(invoice: InvoiceRecord): string {
  if (!invoice.fields) return "";
  if (!invoice.exceptions.length) {
    return `<div class="clean-banner"><span class="clean-check">✓</span><div><strong>No deterministic exceptions found</strong><p>The vendor, purchase order, dates, and total matched the checks. A human still makes the decision.</p></div></div>`;
  }
  return `<div class="exception-list">${invoice.exceptions.map((item) => `
    <article class="exception-card severity-${escapeHtml(item.severity)}">
      <div class="exception-top"><span class="severity-dot"></span><strong>${escapeHtml(item.title)}</strong><span class="severity-label">${escapeHtml(item.severity)}</span></div>
      <p>${escapeHtml(item.detail)}</p>
      ${item.evidence?.length ? `<div class="evidence-block"><strong>Field evidence</strong>${item.evidence.map((evidence) => `<div class="evidence-row"><b>${escapeHtml(evidence.field)}</b><span>${escapeHtml(evidence.invoiceValue)}</span><small>${escapeHtml(evidence.comparison.replace("_", " "))}</small><span>${escapeHtml(evidence.referenceLabel)}: ${escapeHtml(evidence.referenceValue)}</span></div>`).join("")}</div>` : ""}
      ${item.reviewReason ? `<div class="review-reason"><strong>Human review reason</strong><span>${escapeHtml(item.reviewReason)}</span></div>` : ""}
    </article>`).join("")}</div>`;
}

function defaultTrace(title: string): TraceStep[] {
  const aiProvider = state.health?.aiProvider ?? "Cloudflare Workers AI";
  const databaseProvider = state.health?.databaseProvider ?? "Cloudflare D1";
  return [
    { step: "1 · Frame the goal", tool: "Workflow", status: "done", observation: `Verify “${title}” through extraction, checks, and human review.` },
    { step: "2 · Extract invoice fields", tool: `${aiProvider} · ${state.health?.model ?? "invoice extraction model"}`, status: "waiting", observation: "Schema-shaped extraction with per-field confidence." },
    { step: "3 · Read vendor and PO records", tool: databaseProvider, status: "waiting", observation: "Compare supplier, tax ID, bank suffix, and PO." },
    { step: "4 · Check arithmetic and risk", tool: "Deterministic rules", status: "waiting", observation: "Validate dates and totals; search for duplicate invoices." },
    { step: "5 · Explain and route", tool: "AI + review queue", status: "waiting", observation: "Summarize evidence and wait for a manager decision." },
  ];
}

function renderTrace(invoice: InvoiceRecord): string {
  const steps = state.failedTrace && state.selectedId === invoice.id
    ? state.failedTrace
    : invoice.trace.length ? invoice.trace : defaultTrace(invoice.title);
  return `<ol class="trace-list">${steps.map((step) => `
    <li class="trace-item trace-${escapeHtml(step.status)}">
      <span class="trace-marker">${step.status === "done" ? "✓" : step.status === "error" ? "!" : step.status === "fallback" ? "↺" : "·"}</span>
      <div><div class="trace-title-row"><strong>${escapeHtml(step.step)}</strong><span>${escapeHtml(step.status)}</span></div><div class="trace-tool">${escapeHtml(step.tool)}</div><p>${escapeHtml(step.observation)}</p></div>
    </li>`).join("")}</ol>`;
}

function renderAudit(): string {
  return `<section class="audit-view">
    <div class="section-heading"><div><span class="eyebrow">Governance</span><h2>Audit trail</h2><p>Every intake, model analysis, and human decision is recorded.</p></div><button class="button button-subtle" data-action="back-queue">Back to review</button></div>
    ${state.events.length ? `<div class="audit-table"><div class="audit-head"><span>Event</span><span>Invoice</span><span>Actor</span><span>Reason</span><span>Time</span></div>${state.events.map((event) => `
      <div class="audit-row"><span class="audit-action">${escapeHtml(titleCase(event.action.replace("invoice.", "")))}</span><span class="audit-id">${escapeHtml(event.invoiceId ?? "System")}</span><span>${escapeHtml(event.actor)}</span><span class="audit-reason">${escapeHtml(event.reason)}</span><time>${escapeHtml(formatTime(event.createdAt))}</time></div>`).join("")}</div>` : `<div class="empty-state"><strong>No audit events yet</strong><p>Intake or analyze a synthetic invoice to start the trail.</p></div>`}
  </section>`;
}

function renderUsers(): string {
  const databaseProvider = state.health?.databaseProvider ?? "Cloudflare D1";
  return `<section class="audit-view users-view">
    <div class="section-heading"><div><span class="eyebrow">Access control</span><h2>Team roles</h2><p>JWT claims are checked against the active role in ${escapeHtml(databaseProvider)} on every protected request.</p></div><button class="button button-subtle" data-action="back-queue">Back to review</button></div>
    <div class="role-security-note"><strong>Admin bootstrap</strong><span>An account becomes admin only with the deployment owner’s runtime bootstrap code and only while no active admin exists. Open registrations are employees. Only an admin can change a role.</span></div>
    <div class="user-table"><div class="user-head"><span>Username</span><span>Current role</span><span>Account</span><span>Change role</span></div>${state.users.map((user) => `
      <div class="user-row"><strong>${escapeHtml(user.username)}${user.username === state.user?.username ? ` <small>(you)</small>` : ""}</strong><span class="user-role">${escapeHtml(titleCase(user.role))}</span><span class="user-status">${escapeHtml(titleCase(user.status))}</span><label class="sr-only" for="user-role-${escapeHtml(user.username)}">Change role for ${escapeHtml(user.username)}</label><select id="user-role-${escapeHtml(user.username)}" data-user-role="${escapeHtml(user.username)}"><option value="employee" ${user.role === "employee" ? "selected" : ""}>Employee</option><option value="manager" ${user.role === "manager" ? "selected" : ""}>Manager</option><option value="admin" ${user.role === "admin" ? "selected" : ""}>Admin</option></select></div>`).join("")}</div>
  </section>`;
}

function renderAuth(): string {
  const registering = state.authMode === "register";
  const hosted = state.health?.hostedSyntheticOnly === true;
  return `<div class="auth-shell"><div class="auth-brand"><span class="brand-mark"><span></span><span></span><span></span></span><span class="brand-name">Ledger<span>Flow</span></span></div>
    <section class="auth-card panel"><span class="eyebrow">SECURE REVIEW WORKSPACE</span><h1>${registering ? "Create your account" : "Welcome back"}</h1><p>${registering ? "Create a username and password to enter the invoice review workspace." : "Sign in to review invoices and record decisions."}</p>
      ${state.error ? `<div class="inline-error" role="alert"><strong>Sign-in issue</strong><span>${escapeHtml(state.error)}</span></div>` : ""}
      ${!state.health?.authConfigured ? `<div class="inline-error"><strong>Authentication is not configured</strong><span>The server needs a runtime JWT secret before accounts can be created.</span></div>` : ""}
      <form id="auth-form"><label for="auth-username">Username<input id="auth-username" name="username" autocomplete="username" minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,23}" required placeholder="e.g. sam.review" /></label><label for="auth-password">Password<input id="auth-password" name="password" type="password" autocomplete="${registering ? "new-password" : "current-password"}" minlength="${registering ? "12" : "1"}" maxlength="64" required placeholder="${registering ? "At least 12 characters" : "Your password"}" /></label><button class="button button-primary auth-submit" type="submit" ${state.busy || !state.health?.authConfigured ? "disabled" : ""}>${state.busy ? "Working…" : registering ? "Create account" : "Sign in"}</button></form>
      <button class="text-button auth-switch" data-action="toggle-auth">${registering ? "Already registered? Sign in" : "New here? Create an account"}</button>
      ${registering ? `<label for="admin-bootstrap-code">Admin bootstrap code <span>(optional)</span><input id="admin-bootstrap-code" name="bootstrapCode" type="password" autocomplete="off" maxlength="256" placeholder="Leave blank for employee access" /></label>` : ""}
      <div class="first-admin-note"><span>✦</span><p>Open registrations start as employees. The deployment owner can provide a private runtime bootstrap code to create an admin when no active admin exists.</p></div>
      <div class="auth-data-note"><strong>${hosted ? "Hosted AI data notice" : "Use demo data only"}</strong><span>${hosted ? "Hosted AI can process only the built-in synthetic invoice samples. NVIDIA logs prompts and outputs for product improvement; this model is trial-only and not for production or business-critical use. Never submit personal, confidential, or real financial data." : "This build is for synthetic invoices. Do not enter real financial information."}</span></div>
    </section><div class="auth-foot">JWT sessions expire after 4 hours · Passwords are PBKDF2-hashed · No payment tools</div></div>`;
}

function renderDecision(invoice: InvoiceRecord): string {
  const databaseProvider = state.health?.databaseProvider ?? "Cloudflare D1";
  if (state.role === "employee") {
    return `<div class="role-note"><span class="role-icon">↗</span><div><strong>Human approval is a manager step</strong><p>Sign in with a manager or admin account to record a decision. This role is checked by the backend from your signed JWT and current ${escapeHtml(databaseProvider)} account.</p></div></div>`;
  }
  if (!invoice.fields) return `<div class="role-note"><span class="role-icon">○</span><div><strong>Run verification first</strong><p>Decisions are available after extraction and deterministic checks complete.</p></div></div>`;
  if (invoice.status === "approved" || invoice.status === "rejected") return `<div class="decision-complete"><span>✓</span><div><strong>${escapeHtml(statusLabel(invoice.status))}</strong><p>Final demo decision recorded. No payment action was taken.</p></div></div>`;
  return `<form id="decision-form" class="decision-form">
    <label for="decision-reason">Reviewer reason <span>required</span></label>
    <textarea id="decision-reason" name="reason" rows="2" minlength="8" maxlength="500" placeholder="Record the evidence behind this decision…" required></textarea>
    <div class="decision-actions">
      <button class="button button-primary" name="decision" value="approve" type="submit" ${state.busy ? "disabled" : ""}>Approve for demo</button>
      <button class="button button-danger" name="decision" value="reject" type="submit" ${state.busy ? "disabled" : ""}>Reject</button>
      <button class="button button-subtle" name="decision" value="request_information" type="submit" ${state.busy ? "disabled" : ""}>Request info</button>
    </div>
    <p class="decision-footnote">A decision records a reviewer outcome only. LedgerFlow has no payment or ledger-write tool.</p>
  </form>`;
}

function renderInvoice(invoice: InvoiceRecord | undefined): string {
  if (!invoice) return `<div class="empty-detail"><div class="empty-art">LF</div><h2>Select an invoice</h2><p>Choose an item from the queue to see its source, extracted fields, checks, and audit trail.</p></div>`;
  const isPending = invoice.status === "pending";
  const trace = state.failedTrace && state.selectedId === invoice.id ? state.failedTrace : invoice.trace;
  const showExplanation = invoice.explanation || (trace.some((step) => step.status === "fallback") ? "A model explanation was unavailable; the deterministic findings remain visible." : null);
  return `<article class="invoice-detail">
    <div class="detail-header">
      <div><span class="eyebrow">Invoice review</span><h2>${escapeHtml(invoice.title)}</h2><div class="detail-meta"><span class="pill ${statusClass(invoice.status)}">${escapeHtml(statusLabel(invoice.status))}</span><span>Added ${escapeHtml(formatTime(invoice.createdAt))}</span><span>Intake by ${escapeHtml(invoice.ownerRole)}</span></div></div>
      ${isPending ? `<button class="button button-primary analyze-button" data-action="analyze" data-id="${escapeHtml(invoice.id)}" ${state.busy || !state.health?.aiConfigured ? "disabled" : ""}><span class="button-spark">✦</span>${state.busy ? "Verifying…" : "Run AI verification"}</button>` : `<div class="recommendation"><span class="recommendation-kicker">System route</span><strong>${escapeHtml(invoice.recommendation ?? statusLabel(invoice.status))}</strong></div>`}
    </div>
    ${state.error ? `<div class="inline-error" role="alert"><strong>Workflow stopped</strong><span>${escapeHtml(state.error)}</span>${state.failedTrace ? `<button class="text-button" data-action="clear-error">Dismiss</button>` : ""}</div>` : ""}
    <div class="detail-grid">
      <section class="source-card panel"><div class="panel-heading"><div><span class="eyebrow">01 · Source text</span><h3>Invoice supplied</h3></div><span class="synthetic-badge">Synthetic</span></div><pre>${escapeHtml(invoice.sourceText)}</pre></section>
      <section class="panel trace-panel"><div class="panel-heading"><div><span class="eyebrow">02 · Execution trace</span><h3>Plan and observations</h3></div><span class="trace-live">${invoice.trace.length || state.failedTrace ? "Recorded" : "Ready"}</span></div>${renderTrace(invoice)}</section>
    </div>
    <section class="panel extraction-panel"><div class="panel-heading"><div><span class="eyebrow">03 · AI extraction</span><h3>Fields for reviewer</h3></div>${invoice.fields ? `<span class="confidence-chip">${keyFieldsConfidence(invoice.confidence)}% lowest key-field confidence</span>` : `<span class="muted">Awaiting model</span>`}</div>${renderFields(invoice)}</section>
    <section class="panel checks-panel"><div class="panel-heading"><div><span class="eyebrow">04 · Deterministic checks</span><h3>Exceptions and evidence</h3></div>${invoice.fields ? `<span class="exception-count ${invoice.exceptions.length ? "has-exceptions" : "no-exceptions"}">${invoice.exceptions.length} flagged</span>` : ""}</div>${renderExceptions(invoice)}${showExplanation ? `<div class="ai-explanation"><span class="explanation-mark">✦</span><div><span class="eyebrow">AI exception explanation</span><p>${escapeHtml(showExplanation)}</p></div></div>` : ""}</section>
    <section class="panel decision-panel"><div class="panel-heading"><div><span class="eyebrow">05 · Human decision</span><h3>Reviewer action</h3></div><span class="human-required">Human required</span></div>${renderDecision(invoice)}</section>
  </article>`;
}

function renderQueue() {
  const counts = stats();
  const rows = filteredInvoices();
  const selected = state.invoices.find((invoice) => invoice.id === state.selectedId);
  return `<div class="dashboard-grid">
    <section class="stat-card stat-pending"><div class="stat-label"><span class="stat-icon">◷</span>Pending intake</div><div class="stat-number">${counts.pending.toString().padStart(2, "0")}</div><p>Waiting for AI verification</p><div class="stat-line"></div></section>
    <section class="stat-card stat-processed"><div class="stat-label"><span class="stat-icon">✓</span>Processed</div><div class="stat-number">${counts.processed.toString().padStart(2, "0")}</div><p>Checked and awaiting or past review</p><div class="stat-line"></div></section>
    <section class="stat-card stat-escalated"><div class="stat-label"><span class="stat-icon">!</span>Escalated</div><div class="stat-number">${counts.escalated.toString().padStart(2, "0")}</div><p>Needs manager attention</p><div class="stat-line"></div></section>
    <section class="stat-card stat-ai"><div class="stat-label"><span class="stat-icon">✦</span>AI calls left today</div><div class="stat-number">${state.health?.callsRemaining ?? "—"}</div><p>App safety cap · resets at 00:00 UTC</p><div class="stat-line"></div></section>
  </div>
  ${state.newIntakeOpen && state.health?.customIntakeAllowed !== false ? `<section class="intake-card panel"><div class="panel-heading"><div><span class="eyebrow">New synthetic intake</span><h3>Add invoice to the queue</h3></div><button class="icon-button" data-action="close-intake" aria-label="Close intake">×</button></div><form id="intake-form"><div class="input-row"><label>Review label<input name="title" maxlength="90" placeholder="Supplier · invoice number" required /></label><div class="intake-warning"><strong>Demo data only</strong><span>The server sends this text to the configured model. Use synthetic invoices; do not paste real financial data.</span></div></div><label>Invoice text<textarea name="sourceText" rows="5" minlength="40" maxlength="8000" placeholder="Paste a synthetic invoice sample…" required></textarea></label><div class="intake-actions"><span>Up to 8,000 characters · stored in ${escapeHtml(state.health?.databaseProvider ?? "Cloudflare D1")}</span><button class="button button-primary" type="submit" ${state.busy ? "disabled" : ""}>Add to review queue</button></div></form></section>` : ""}
  <div class="workbench">
    <aside class="queue-panel panel">
      <div class="queue-panel-head"><div><span class="eyebrow">Work queue</span><h2>Invoices <span>${state.invoices.length}</span></h2></div>${state.health?.customIntakeAllowed !== false && (state.role === "employee" || state.role === "admin") ? `<button class="button button-small" data-action="new-intake">＋ New</button>` : ""}</div>
      <div class="filter-tabs" role="tablist">${(["all", "pending", "escalated", "processed"] as const).map((filter) => `<button class="filter-tab ${state.filter === filter ? "active" : ""}" data-filter="${filter}" role="tab" aria-selected="${state.filter === filter}">${titleCase(filter)}</button>`).join("")}</div>
      <div class="invoice-list">${rows.length ? rows.map((invoice) => `
        <button class="invoice-row ${invoice.id === state.selectedId ? "selected" : ""}" data-action="select-invoice" data-id="${escapeHtml(invoice.id)}">
          <span class="invoice-row-top"><span class="invoice-vendor">${escapeHtml(invoice.fields?.vendorName ?? invoice.title.split(" · ")[0])}</span><span class="row-dot ${statusClass(invoice.status)}"></span></span>
          <span class="invoice-number">${escapeHtml(invoice.fields?.invoiceNumber ?? invoice.title.split(" · ")[1] ?? "Awaiting extraction")}</span>
          <span class="invoice-row-bottom"><span class="pill ${statusClass(invoice.status)}">${escapeHtml(statusLabel(invoice.status))}</span>${invoice.exceptions.length ? `<span class="exception-mini">${invoice.exceptions.length} flags</span>` : ""}</span>
        </button>`).join("") : `<div class="list-empty">No invoices in this view.</div>`}</div>
      <div class="queue-panel-foot"><span class="queue-foot-dot"></span>Sample records are synthetic and safe for this demo</div>
    </aside>
    <section class="detail-panel">${renderInvoice(selected)}</section>
  </div>`;
}

function render(): void {
  if (!state.user) {
    app!.innerHTML = renderAuth();
    bindAuthEvents();
    return;
  }
  const isManager = state.role === "manager" || state.role === "admin";
  const hosted = state.health?.hostedSyntheticOnly === true;
  const aiProvider = state.health?.aiProvider ?? "Cloudflare Workers AI";
  const databaseProvider = state.health?.databaseProvider ?? "Cloudflare D1";
  app!.innerHTML = `<div class="app-shell">
    <header class="topbar">
      <a href="#" class="brand" aria-label="LedgerFlow home"><span class="brand-mark"><span></span><span></span><span></span></span><span class="brand-name">Ledger<span>Flow</span></span><span class="brand-tag">AI REVIEW</span></a>
      <div class="topbar-right"><span class="connection-pill ${state.health?.aiConfigured ? "connected" : "disconnected"}"><span class="connection-dot"></span>${state.health?.aiConfigured ? `${escapeHtml(aiProvider)} ready` : "AI unavailable"}</span><span class="identity-chip"><span class="identity-avatar">${escapeHtml(state.user.username.slice(0, 1).toUpperCase())}</span><span><strong>${escapeHtml(state.user.username)}</strong><small>${escapeHtml(titleCase(state.role))}</small></span></span><button class="text-button logout-button" data-action="logout">Sign out</button></div>
    </header>
    <main class="page-wrap">
      <section class="page-intro"><div><span class="eyebrow intro-eyebrow">FINANCE OPS · CONTROLLED WORKFLOW</span><h1>Every invoice earns<br /><em>its approval.</em></h1><p>AI organizes the evidence. Rules check the facts. People make the call.</p></div><div class="intro-side"><div class="no-payments"><span class="no-payments-icon">⊘</span><div><strong>Payment actions disabled</strong><span>Review only · no ledger writes</span></div></div><div class="header-actions">${isManager ? `<button class="button button-subtle audit-button" data-action="show-audit"><span class="audit-icon">▤</span>Audit trail</button>` : ""}${state.role === "admin" ? `<button class="button button-subtle audit-button" data-action="show-users"><span class="audit-icon">♙</span>Team roles</button>` : ""}</div></div></section>
      <div class="demo-banner"><span class="demo-banner-mark">i</span><span><strong>${hosted ? "Hosted AI data notice:" : "Demo safety:"}</strong> ${hosted ? "Only the built-in synthetic invoice samples are allowed. NVIDIA logs prompts and outputs for product improvement; the route is trial-only, not for production or business-critical use. Do not submit personal, confidential, or real financial data." : "Use synthetic invoice/vendor data only. Password-backed JWT roles are enforced by the backend. Do not enter real financial information."}</span><span class="banner-end">Data lives in ${escapeHtml(databaseProvider)}</span></div>
      ${state.view === "audit" ? renderAudit() : state.view === "users" ? renderUsers() : renderQueue()}
      <footer class="page-footer"><span>LedgerFlow · Build to Ship · Theme 6</span><span>AI suggests · rules verify · humans decide</span><span>${escapeHtml(aiProvider)} · ${escapeHtml(databaseProvider)}</span></footer>
    </main>
  </div>`;
  bindEvents();
}

function bindEvents(): void {
  document.querySelectorAll<HTMLElement>("[data-filter]").forEach((button) => button.addEventListener("click", () => {
    state.filter = button.dataset.filter as typeof state.filter;
    render();
  }));

  document.querySelectorAll<HTMLElement>("[data-action]").forEach((element) => element.addEventListener("click", async () => {
    const action = element.dataset.action;
    if (action === "select-invoice") {
      state.selectedId = element.dataset.id ?? null;
      state.failedTrace = null;
      state.error = null;
      render();
    } else if (action === "new-intake") {
      state.newIntakeOpen = true;
      render();
      document.querySelector<HTMLInputElement>("#intake-form input[name=title]")?.focus();
    } else if (action === "close-intake") {
      state.newIntakeOpen = false;
      render();
    } else if (action === "show-audit") {
      if (state.role === "employee") return;
      state.view = "audit";
      await loadEvents();
      render();
    } else if (action === "show-users") {
      if (state.role !== "admin") return;
      state.view = "users";
      await loadUsers();
      render();
    } else if (action === "back-queue") {
      state.view = "queue";
      render();
    } else if (action === "logout") {
      sessionStorage.removeItem("ledgerflow-token");
      state.token = null;
      state.user = null;
      state.authMode = "login";
      state.view = "queue";
      state.error = null;
      state.events = [];
      render();
    } else if (action === "toggle-auth") {
      state.authMode = state.authMode === "login" ? "register" : "login";
      state.error = null;
      render();
    } else if (action === "clear-error") {
      state.error = null;
      state.failedTrace = null;
      render();
    } else if (action === "analyze") {
      await analyze(element.dataset.id ?? "");
    }
  }));

  document.querySelector<HTMLFormElement>("#intake-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    state.busy = true;
    state.error = null;
    render();
    try {
      const result = await api<{ invoice: InvoiceRecord }>("/api/invoices", {
        method: "POST",
        body: JSON.stringify({ title: data.get("title"), sourceText: data.get("sourceText") }),
      });
      state.busy = false;
      state.selectedId = result.invoice.id;
      state.newIntakeOpen = false;
      await refresh();
    } catch (error) {
      state.error = error instanceof Error ? error.message : "Could not add invoice.";
      state.busy = false;
      render();
    }
  });

  document.querySelector<HTMLFormElement>("#decision-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const submitter = (event as SubmitEvent).submitter as HTMLButtonElement | null;
    const reason = new FormData(form).get("reason");
    if (!submitter?.value || !state.selectedId) return;
    state.busy = true;
    state.error = null;
    render();
    try {
      await api(`/api/invoices/${encodeURIComponent(state.selectedId)}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision: submitter.value, reason }),
      });
      state.busy = false;
      await refresh();
      if (state.view === "audit") await loadEvents();
    } catch (error) {
      state.busy = false;
      state.error = error instanceof Error ? error.message : "Decision was not recorded.";
      render();
    }
  });

  document.querySelectorAll("[data-user-role]").forEach((node) => (node as unknown as HTMLSelectElement).addEventListener("change", async () => {
    const select = node as unknown as HTMLSelectElement;
    const username = select.dataset.userRole;
    if (!username || select.value === state.users.find((item) => item.username === username)?.role) return;
    try {
      await api(`/api/users/${encodeURIComponent(username)}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: select.value }),
      });
      if (username === state.user?.username) {
        sessionStorage.removeItem("ledgerflow-token");
        state.token = null;
        state.user = null;
        state.error = "Your role changed. Sign in again to receive an updated JWT.";
      } else {
        state.error = null;
      }
      await refresh();
    } catch (error) {
      state.error = error instanceof Error ? error.message : "Role update failed.";
      await loadUsers();
      render();
    }
  }));
}

function bindAuthEvents(): void {
  document.querySelector<HTMLElement>("[data-action='toggle-auth']")?.addEventListener("click", () => {
    state.authMode = state.authMode === "login" ? "register" : "login";
    state.error = null;
    render();
  });
  document.querySelector<HTMLFormElement>("#auth-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    state.busy = true;
    state.error = null;
    render();
    try {
      const endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
      const result = await api<{ token: string; user: { username: string; role: DemoRole } }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ username: data.get("username"), password: data.get("password"), bootstrapCode: data.get("bootstrapCode") }),
      });
      state.token = result.token;
      sessionStorage.setItem("ledgerflow-token", result.token);
      state.user = result.user;
      state.role = result.user.role;
      state.busy = false;
      state.error = null;
      state.view = "queue";
      await refresh();
    } catch (error) {
      state.busy = false;
      state.error = error instanceof Error ? error.message : "Authentication failed.";
      render();
    }
  });
}

async function analyze(invoiceId: string): Promise<void> {
  state.busy = true;
  state.error = null;
  state.failedTrace = null;
  render();
  try {
    const result = await api<{ invoice: InvoiceRecord }>(`/api/invoices/${encodeURIComponent(invoiceId)}/analyze`, { method: "POST" });
    const existingIndex = state.invoices.findIndex((invoice) => invoice.id === invoiceId);
    if (existingIndex >= 0 && result.invoice) state.invoices[existingIndex] = result.invoice;
    state.selectedId = invoiceId;
    state.busy = false;
    await refresh();
  } catch (error) {
    const apiError = error as ApiError;
    state.busy = false;
    state.error = apiError.message;
    state.failedTrace = apiError.trace ?? null;
    await refresh(false);
  }
}

async function loadEvents(): Promise<void> {
  try {
    const result = await api<{ events: AuditEvent[] }>("/api/audit");
    state.events = result.events;
  } catch (error) {
    state.error = error instanceof Error ? error.message : "Could not read the audit trail.";
  }
}

async function loadUsers(): Promise<void> {
  try {
    const result = await api<{ users: Array<{ username: string; role: DemoRole; status: string; created_at: string }> }>("/api/users");
    state.users = result.users;
  } catch (error) {
    state.error = error instanceof Error ? error.message : "Could not read users.";
  }
}

async function refresh(showError = true): Promise<void> {
  try {
    if (!state.token) {
      state.user = null;
      state.health = await api<AppHealth>("/api/health");
      render();
      return;
    }
    const [invoiceResult, health] = await Promise.all([
      api<{ invoices: InvoiceRecord[] }>("/api/invoices"),
      api<AppHealth>("/api/health"),
    ]);
    const profile = await api<{ user: { username: string; role: DemoRole } }>("/api/auth/me");
    state.user = profile.user;
    state.role = profile.user.role;
    state.invoices = invoiceResult.invoices;
    state.health = health;
    if (!state.selectedId || !state.invoices.some((invoice) => invoice.id === state.selectedId)) {
      state.selectedId = state.invoices[0]?.id ?? null;
    }
    if (state.view === "audit") await loadEvents();
    if (state.view === "users" && state.role === "admin") await loadUsers();
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes("session")) {
      sessionStorage.removeItem("ledgerflow-token");
      state.token = null;
      state.user = null;
      state.error = "Your session expired or your role changed. Sign in again.";
    } else if (showError) {
      state.error = error instanceof Error ? error.message : "Could not connect to the LedgerFlow API.";
    }
  }
  render();
}

void refresh();
