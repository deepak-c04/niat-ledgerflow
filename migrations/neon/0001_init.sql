CREATE TABLE IF NOT EXISTS vendors (
  vendor_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  tax_id TEXT NOT NULL,
  bank_last4 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  po_number TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(vendor_id),
  amount DOUBLE PRECISION NOT NULL,
  currency TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_text TEXT NOT NULL,
  owner_role TEXT NOT NULL DEFAULT 'employee',
  status TEXT NOT NULL DEFAULT 'pending',
  fields_json TEXT,
  confidence_json TEXT,
  exceptions_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT,
  recommendation TEXT,
  trace_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  invoice_id TEXT REFERENCES invoices(id),
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage (
  usage_day TEXT PRIMARY KEY,
  calls INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('employee', 'manager', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_attempts (
  username TEXT NOT NULL,
  usage_day TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (username, usage_day)
);

CREATE TABLE IF NOT EXISTS request_limits (
  bucket_key TEXT PRIMARY KEY,
  window_start BIGINT NOT NULL,
  requests INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS analysis_locks (
  invoice_id TEXT PRIMARY KEY REFERENCES invoices(id),
  claim_token TEXT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS invoices_status_created_idx ON invoices(status, created_at DESC);
CREATE INDEX IF NOT EXISTS audit_invoice_created_idx ON audit_events(invoice_id, created_at DESC);
CREATE INDEX IF NOT EXISTS users_role_status_idx ON users(role, status);

INSERT INTO vendors (vendor_id, name, aliases_json, tax_id, bank_last4, status) VALUES
  ('vendor-oak-ember', 'Oak & Ember Studio', '["Oak and Ember Studio","Oak Ember"]', 'SYNTH-TAX-001', '8421', 'active'),
  ('vendor-bluepeak', 'BluePeak Freight', '["Blue Peak Freight"]', 'SYNTH-TAX-002', '7743', 'active'),
  ('vendor-cedar-it', 'Cedar IT Services', '["Cedar Information Technology"]', 'SYNTH-TAX-003', '5012', 'active')
ON CONFLICT (vendor_id) DO NOTHING;

INSERT INTO purchase_orders (po_number, vendor_id, amount, currency, status) VALUES
  ('PO-4102', 'vendor-oak-ember', 600.00, 'USD', 'open'),
  ('PO-5208', 'vendor-bluepeak', 1800.00, 'USD', 'open'),
  ('PO-6310', 'vendor-cedar-it', 1200.00, 'USD', 'open')
ON CONFLICT (po_number) DO NOTHING;
