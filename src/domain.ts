export const MODEL_ID = "@cf/zai-org/glm-4.7-flash";
export const DAILY_AI_CALL_LIMIT = 20;
export const LOW_CONFIDENCE_THRESHOLD = 0.72;

export type Severity = "high" | "medium" | "low";
export type DemoRole = "employee" | "manager" | "admin";
export type InvoiceStatus = "pending" | "processed" | "escalated" | "approved" | "rejected" | "needs_information";

export interface InvoiceFields {
  vendorName: string | null;
  vendorTaxId: string | null;
  invoiceNumber: string | null;
  purchaseOrderNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: string | null;
  subtotal: number | null;
  taxAmount: number | null;
  total: number | null;
  bankLast4: string | null;
  description: string | null;
}

export type FieldConfidence = Partial<Record<keyof InvoiceFields, number>>;

export interface FieldEvidence {
  field: string;
  invoiceValue: string;
  referenceLabel: string;
  referenceValue: string;
  comparison: "match" | "near" | "mismatch" | "unavailable";
}

export interface ExceptionFlag {
  code: string;
  severity: Severity;
  title: string;
  detail: string;
  evidence?: FieldEvidence[];
  reviewReason?: string;
}

export interface VendorRecord {
  vendor_id: string;
  name: string;
  aliases_json: string;
  tax_id: string;
  bank_last4: string;
  status: string;
}

export interface PurchaseOrderRecord {
  po_number: string;
  vendor_id: string;
  amount: number;
  currency: string;
  status: string;
}

export interface ExistingInvoice {
  id: string;
  fields: InvoiceFields | null;
}

export interface TraceStep {
  step: string;
  tool: string;
  status: "done" | "waiting" | "error" | "fallback";
  observation: string;
}

export interface InvoiceRecord {
  id: string;
  title: string;
  sourceText: string;
  ownerRole: DemoRole;
  status: InvoiceStatus;
  fields: InvoiceFields | null;
  confidence: FieldConfidence;
  exceptions: ExceptionFlag[];
  explanation: string | null;
  recommendation: string | null;
  trace: TraceStep[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceCounts {
  pending: number;
  processed: number;
  escalated: number;
}

export interface AuditEvent {
  id: string;
  invoiceId: string | null;
  action: string;
  actor: string;
  reason: string;
  createdAt: string;
}

export interface SyntheticSample {
  id: string;
  title: string;
  sourceText: string;
}

export const SYNTHETIC_SAMPLES: SyntheticSample[] = [
  {
    id: "demo-invoice-001",
    title: "Oak & Ember Studio · OES-2026-1042",
    sourceText: `SUPPLIER INVOICE — SYNTHETIC SAMPLE\nVendor: Oak & Ember Studio\nTax ID: SYNTH-TAX-001\nInvoice number: OES-2026-1042\nPurchase order: PO-4102\nIssue date: 2026-11-02\nDue date: 2026-12-02\nCurrency: USD\nDescription: Quarterly design support\nSubtotal: 520.00\nTax: 41.60\nTotal due: 561.60\nBank account ending: 8421`,
  },
  {
    id: "demo-invoice-002",
    title: "BluePeak Freight · BPF-2026-0781",
    sourceText: `SUPPLIER INVOICE — SYNTHETIC SAMPLE\nVendor: BluePeak Freight\nTax ID: SYNTH-TAX-002\nInvoice number: BPF-2026-0781\nPurchase order: PO-5208\nIssue date: 2026-11-09\nDue date: 2026-12-09\nCurrency: USD\nDescription: Regional delivery services\nSubtotal: 1440.00\nTax: 115.20\nTotal due: 1612.20\nBank account ending: 1907`,
  },
  {
    id: "demo-invoice-003",
    title: "Cedar IT Services · CIT-2026-0114",
    sourceText: `SUPPLIER INVOICE — SYNTHETIC SAMPLE\nVendor: Cedar IT Services\nTax ID: SYNTH-TAX-003\nInvoice number: CIT-2026-0114\nPurchase order: PO-6310\nIssue date: 2026-11-20\nDue date: 2026-11-15\nCurrency: USD\nDescription: Endpoint support renewal\nSubtotal: 980.00\nTax: 78.40\nTotal due: 1058.40\nBank account ending: 5012`,
  },
  {
    id: "demo-invoice-004",
    title: "Oak & Ember Studio · duplicate OES-2026-1042",
    sourceText: `SUPPLIER INVOICE — SYNTHETIC SAMPLE\nVendor: Oak & Ember Studio\nTax ID: SYNTH-TAX-001\nInvoice number: OES-2026-1042\nPurchase order: PO-4102\nIssue date: 2026-11-02\nDue date: 2026-12-02\nCurrency: USD\nDescription: Quarterly design support — duplicate copy\nSubtotal: 520.00\nTax: 41.60\nTotal due: 561.60\nBank account ending: 8421`,
  },
];

export interface ParsedModelOutput {
  fields: InvoiceFields;
  confidence: FieldConfidence;
}

const FIELD_KEYS: (keyof InvoiceFields)[] = [
  "vendorName",
  "vendorTaxId",
  "invoiceNumber",
  "purchaseOrderNumber",
  "issueDate",
  "dueDate",
  "currency",
  "subtotal",
  "taxAmount",
  "total",
  "bankLast4",
  "description",
];

function textOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length ? normalized.slice(0, 240) : null;
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const cleaned = value.replace(/[,\s$]/g, "");
    if (/^-?\d+(?:\.\d{1,4})?$/.test(cleaned)) {
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

function confidenceOrDefault(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

function jsonObjectFromText(raw: string): Record<string, unknown> {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI response did not contain a JSON object.");
  const value: unknown = JSON.parse(raw.slice(start, end + 1));
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("AI response JSON was not an object.");
  }
  return value as Record<string, unknown>;
}

function textFromAIContent(value: unknown, depth = 0): string | null {
  if (typeof value === "string") return value;
  if (depth > 5 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    const parts = value.map((item) => textFromAIContent(item, depth + 1)).filter((item): item is string => item !== null);
    return parts.length ? parts.join("") : null;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["text", "content", "output_text", "response", "output", "result", "choices", "message", "parts", "value", "data"]) {
    const text = textFromAIContent(record[key], depth + 1);
    if (text !== null) return text;
  }
  return null;
}

function structuredAIJSON(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = structuredAIJSON(item, depth + 1);
      if (found !== null) return found;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  if (("fields" in record && "confidence" in record) || "summary" in record || "explanation" in record) {
    return JSON.stringify(record);
  }
  for (const key of ["content", "output", "result", "response", "choices", "message", "parts", "value", "data"]) {
    const found = structuredAIJSON(record[key], depth + 1);
    if (found !== null) return found;
  }
  return null;
}

export function aiResponseText(value: unknown): string {
  const text = textFromAIContent(value);
  if (text !== null) return text;
  const structured = structuredAIJSON(value);
  if (structured !== null) return structured;
  let shape: string = typeof value;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    shape = Array.isArray(value) ? `array(${value.length})` : "object";
    const choices = record.choices;
    if (Array.isArray(choices) && choices[0] && typeof choices[0] === "object") {
      const choice = choices[0] as Record<string, unknown>;
      shape += ` choice=${Object.keys(choice).slice(0, 4).join(",")}`;
      const message = choice.message;
      if (message && typeof message === "object") {
        const messageRecord = message as Record<string, unknown>;
        shape += ` message=${Object.keys(messageRecord).slice(0, 3).join(",")}`;
        const content = messageRecord.content;
        shape += ` choices[0].message.content=${Array.isArray(content) ? `array(${content.length})` : typeof content}`;
        if (content && typeof content === "object" && !Array.isArray(content)) {
          shape += ` contentKeys=${Object.keys(content as Record<string, unknown>).slice(0, 8).join(",")}`;
        }
      }
    }
  }
  throw new Error(`AI response did not include text (${shape}).`);
}

export function parseModelOutput(raw: string): ParsedModelOutput {
  const parsed = jsonObjectFromText(raw);
  const rawFields = parsed.fields && typeof parsed.fields === "object"
    ? parsed.fields as Record<string, unknown>
    : parsed;
  const rawConfidence = parsed.confidence && typeof parsed.confidence === "object"
    ? parsed.confidence as Record<string, unknown>
    : {};
  const fields: InvoiceFields = {
    vendorName: textOrNull(rawFields.vendorName),
    vendorTaxId: textOrNull(rawFields.vendorTaxId),
    invoiceNumber: textOrNull(rawFields.invoiceNumber),
    purchaseOrderNumber: textOrNull(rawFields.purchaseOrderNumber),
    issueDate: textOrNull(rawFields.issueDate),
    dueDate: textOrNull(rawFields.dueDate),
    currency: textOrNull(rawFields.currency)?.toUpperCase() ?? null,
    subtotal: numberOrNull(rawFields.subtotal),
    taxAmount: numberOrNull(rawFields.taxAmount),
    total: numberOrNull(rawFields.total),
    bankLast4: textOrNull(rawFields.bankLast4)?.replace(/\D/g, "").slice(-4) ?? null,
    description: textOrNull(rawFields.description),
  };
  const confidence: FieldConfidence = {};
  for (const key of FIELD_KEYS) confidence[key] = confidenceOrDefault(rawConfidence[key]);
  return { fields, confidence };
}

export function parseStoredFields(value: string | null | undefined): InvoiceFields | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as InvoiceFields;
  } catch {
    return null;
  }
}

export function parseStoredObject<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function normalizeName(value: string | null | undefined): string {
  return (value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function resolveVendor(fields: InvoiceFields, vendors: VendorRecord[]): VendorRecord | null {
  if (!fields.vendorName) return null;
  const name = normalizeName(fields.vendorName);
  return vendors.find((vendor) => {
    const aliases = parseStoredObject<string[]>(vendor.aliases_json, []);
    return [vendor.name, ...aliases].some((candidate) => normalizeName(candidate) === name);
  }) ?? null;
}

function isRealIsoDate(value: string | null): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function datesWithinDays(left: string | null, right: string | null, days: number): boolean {
  if (!isRealIsoDate(left) || !isRealIsoDate(right)) return false;
  const difference = Math.abs(new Date(`${left}T00:00:00.000Z`).getTime() - new Date(`${right}T00:00:00.000Z`).getTime());
  return difference <= days * 24 * 60 * 60 * 1000;
}

function normalizeCurrency(value: string | null): string {
  return (value ?? "").trim().toUpperCase();
}

function amountsMatch(left: number | null, right: number | null, leftCurrency: string | null, rightCurrency: string | null): boolean {
  return left !== null && right !== null && normalizeCurrency(leftCurrency) !== "" &&
    normalizeCurrency(leftCurrency) === normalizeCurrency(rightCurrency) &&
    Math.round(left * 100) === Math.round(right * 100);
}

function invoiceNumbersNear(left: string | null, right: string | null): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a || !b || a.length < 6 || b.length < 6 || a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const mismatches: number[] = [];
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) mismatches.push(index);
      if (mismatches.length > 2) return false;
    }
    if (mismatches.length === 1) return true;
    return mismatches.length === 2 && mismatches[1] === mismatches[0] + 1 &&
      a[mismatches[0]] === b[mismatches[1]] && a[mismatches[1]] === b[mismatches[0]];
  }
  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  let longIndex = 0;
  let shortIndex = 0;
  let edits = 0;
  while (shortIndex < shorter.length) {
    if (longer[longIndex] === shorter[shortIndex]) {
      longIndex += 1;
      shortIndex += 1;
    } else {
      edits += 1;
      longIndex += 1;
      if (edits > 1) return false;
    }
  }
  edits += longer.length - longIndex;
  return edits === 1;
}

function comparisonEvidence(
  field: string,
  invoiceValue: string | number | null,
  referenceLabel: string,
  referenceValue: string | number | null,
  comparison: FieldEvidence["comparison"],
): FieldEvidence {
  return {
    field,
    invoiceValue: String(invoiceValue ?? "Not provided"),
    referenceLabel,
    referenceValue: String(referenceValue ?? "Not provided"),
    comparison,
  };
}

function compareInvoiceNumber(left: string | null, right: string | null): FieldEvidence["comparison"] {
  const normalizedLeft = normalizeName(left);
  const normalizedRight = normalizeName(right);
  if (!normalizedLeft || !normalizedRight) return "unavailable";
  if (normalizedLeft === normalizedRight) return "match";
  return invoiceNumbersNear(left, right) ? "near" : "mismatch";
}

function compareIssueDate(left: string | null, right: string | null): FieldEvidence["comparison"] {
  if (!isRealIsoDate(left) || !isRealIsoDate(right)) return "unavailable";
  if (left === right) return "match";
  return datesWithinDays(left, right, 1) ? "near" : "mismatch";
}

function compareCurrency(left: string | null, right: string | null): FieldEvidence["comparison"] {
  const normalizedLeft = normalizeCurrency(left);
  const normalizedRight = normalizeCurrency(right);
  if (!normalizedLeft || !normalizedRight) return "unavailable";
  return normalizedLeft === normalizedRight ? "match" : "mismatch";
}

function compareTotal(current: InvoiceFields, prior: InvoiceFields): FieldEvidence["comparison"] {
  if (current.total === null || prior.total === null || !normalizeCurrency(current.currency) || !normalizeCurrency(prior.currency)) {
    return "unavailable";
  }
  return amountsMatch(current.total, prior.total, current.currency, prior.currency) ? "match" : "mismatch";
}

function formatTotal(total: number | null, currency: string | null): string | null {
  if (total === null) return null;
  const normalizedCurrency = normalizeCurrency(currency);
  return normalizedCurrency ? `${normalizedCurrency} ${total.toFixed(2)}` : total.toFixed(2);
}

function duplicateEvidence(current: InvoiceFields, prior: InvoiceFields, priorId: string): FieldEvidence[] {
  const currentTotal = formatTotal(current.total, current.currency);
  const priorTotal = formatTotal(prior.total, prior.currency);
  return [
    comparisonEvidence("Vendor", current.vendorName, `Prior invoice ${priorId}`, prior.vendorName, "match"),
    comparisonEvidence("Invoice number", current.invoiceNumber, `Prior invoice ${priorId}`, prior.invoiceNumber,
      compareInvoiceNumber(current.invoiceNumber, prior.invoiceNumber)),
    comparisonEvidence("Issue date", current.issueDate, `Prior invoice ${priorId}`, prior.issueDate,
      compareIssueDate(current.issueDate, prior.issueDate)),
    comparisonEvidence("Currency", current.currency, `Prior invoice ${priorId}`, prior.currency,
      compareCurrency(current.currency, prior.currency)),
    comparisonEvidence("Total", currentTotal, `Prior invoice ${priorId}`, priorTotal,
      compareTotal(current, prior)),
  ];
}

export function validateInvoice(
  fields: InvoiceFields,
  confidence: FieldConfidence,
  vendor: VendorRecord | null,
  purchaseOrder: PurchaseOrderRecord | null,
  existing: ExistingInvoice[],
): ExceptionFlag[] {
  const exceptions: ExceptionFlag[] = [];
  const required: (keyof InvoiceFields)[] = [
    "vendorName", "invoiceNumber", "purchaseOrderNumber", "issueDate", "dueDate", "currency", "subtotal", "taxAmount", "total",
  ];

  for (const key of required) {
    const value = fields[key];
    if (value === null || value === "") {
      exceptions.push({
        code: `missing_${key}`,
        severity: "high",
        title: `Missing ${keyLabel(key)}`,
        detail: `The source did not provide a usable ${keyLabel(key)} value.`,
      });
    } else if ((confidence[key] ?? 0.5) < LOW_CONFIDENCE_THRESHOLD) {
      exceptions.push({
        code: `low_confidence_${key}`,
        severity: "medium",
        title: `Confirm ${keyLabel(key)}`,
        detail: `The AI confidence for ${keyLabel(key)} is ${Math.round((confidence[key] ?? 0.5) * 100)}%, below the ${Math.round(LOW_CONFIDENCE_THRESHOLD * 100)}% review threshold.`,
      });
    }
  }

  if (fields.issueDate && !isRealIsoDate(fields.issueDate)) {
    exceptions.push({
      code: "invalid_issue_date", severity: "high", title: "Invalid invoice date", detail: `Issue date “${fields.issueDate}” is not a valid YYYY-MM-DD date.`,
      evidence: [comparisonEvidence("Issue date", fields.issueDate, "Required format", "YYYY-MM-DD", "mismatch")],
      reviewReason: "Confirm the issue date from the source document before making a decision.",
    });
  }
  if (fields.dueDate && !isRealIsoDate(fields.dueDate)) {
    exceptions.push({
      code: "invalid_due_date", severity: "high", title: "Invalid due date", detail: `Due date “${fields.dueDate}” is not a valid YYYY-MM-DD date.`,
      evidence: [comparisonEvidence("Due date", fields.dueDate, "Required format", "YYYY-MM-DD", "mismatch")],
      reviewReason: "Confirm the due date from the source document before making a decision.",
    });
  }
  if (isRealIsoDate(fields.issueDate) && isRealIsoDate(fields.dueDate) && fields.dueDate! < fields.issueDate!) {
    exceptions.push({
      code: "due_before_issue", severity: "high", title: "Due date is before issue date", detail: `The invoice is dated ${fields.issueDate}, but is due ${fields.dueDate}.`,
      evidence: [comparisonEvidence("Due date", fields.dueDate, "Issue date", fields.issueDate, "mismatch")],
      reviewReason: "Check both dates against the source and request a corrected invoice if the order is wrong.",
    });
  }

  if (fields.subtotal !== null && fields.taxAmount !== null && fields.total !== null) {
    const expected = Number((fields.subtotal + fields.taxAmount).toFixed(2));
    const difference = Number((fields.total - expected).toFixed(2));
    if (fields.subtotal < 0 || fields.taxAmount < 0 || fields.total < 0) {
      exceptions.push({ code: "negative_amount", severity: "high", title: "Negative invoice amount", detail: "One or more extracted amounts are negative; confirm the source before review." });
    } else if (Math.abs(difference) > 0.01) {
      exceptions.push({
        code: "total_mismatch", severity: "high", title: "Total does not add up", detail: `Subtotal plus tax is ${fields.currency ?? ""} ${expected.toFixed(2)}, while the invoice total is ${fields.currency ?? ""} ${fields.total.toFixed(2)} (difference ${fields.currency ?? ""} ${difference.toFixed(2)}).`,
        evidence: [comparisonEvidence("Invoice total", `${fields.currency ?? ""} ${fields.total.toFixed(2)}`, "Calculated subtotal + tax", `${fields.currency ?? ""} ${expected.toFixed(2)}`, "mismatch")],
        reviewReason: "Reconcile the invoice line items, tax, and stated total against the source before approval.",
      });
    }
  }

  if (fields.vendorName && !vendor) {
    exceptions.push({
      code: "vendor_unmatched", severity: "high", title: "Vendor not in register", detail: `“${fields.vendorName}” did not match an active synthetic vendor record.`,
      evidence: [comparisonEvidence("Vendor", fields.vendorName, "Active vendor register", "No match", "mismatch")],
      reviewReason: "Verify the supplier identity through the approved vendor onboarding process before approval.",
    });
  }
  if (vendor && fields.vendorTaxId && fields.vendorTaxId.toLowerCase() !== vendor.tax_id.toLowerCase()) {
    exceptions.push({
      code: "tax_id_mismatch", severity: "high", title: "Vendor tax ID mismatch", detail: `Invoice shows ${fields.vendorTaxId}; vendor record shows ${vendor.tax_id}.`,
      evidence: [comparisonEvidence("Vendor tax ID", fields.vendorTaxId, "Vendor record", vendor.tax_id, "mismatch")],
      reviewReason: "Confirm the legal supplier identity and request a corrected document if the tax ID is wrong.",
    });
  }
  if (vendor && fields.bankLast4 && fields.bankLast4 !== vendor.bank_last4) {
    exceptions.push({
      code: "bank_change", severity: "high", title: "Bank details differ", detail: `Invoice bank ending ${fields.bankLast4} differs from the vendor record ending ${vendor.bank_last4}.`,
      evidence: [comparisonEvidence("Bank account ending", fields.bankLast4, "Vendor record", vendor.bank_last4, "mismatch")],
      reviewReason: "Verify bank detail changes through the approved out-of-band vendor process before approval.",
    });
  }

  if (fields.purchaseOrderNumber) {
    if (!purchaseOrder) {
      exceptions.push({ code: "po_unmatched", severity: "high", title: "Purchase order not found", detail: `Purchase order ${fields.purchaseOrderNumber} was not found in the synthetic PO register.` });
    } else {
      if (vendor && purchaseOrder.vendor_id !== vendor.vendor_id) {
        exceptions.push({
          code: "po_vendor_mismatch", severity: "high", title: "Purchase order vendor mismatch", detail: `Purchase order ${purchaseOrder.po_number} belongs to a different vendor record.`,
          evidence: [comparisonEvidence("Vendor", vendor.name, `PO ${purchaseOrder.po_number}`, purchaseOrder.vendor_id, "mismatch")],
          reviewReason: "Confirm that the invoice and purchase order belong to the same approved supplier.",
        });
      }
      if (fields.currency && normalizeCurrency(fields.currency) !== normalizeCurrency(purchaseOrder.currency)) {
        exceptions.push({
          code: "po_currency_mismatch", severity: "high", title: "Currency differs from purchase order", detail: `Invoice currency is ${fields.currency}; purchase order currency is ${purchaseOrder.currency}.`,
          evidence: [comparisonEvidence("Currency", fields.currency, `PO ${purchaseOrder.po_number}`, purchaseOrder.currency, "mismatch")],
          reviewReason: "Confirm the contract currency and obtain an approved PO correction if needed.",
        });
      }
      if (fields.total !== null && fields.total > purchaseOrder.amount) {
        exceptions.push({
          code: "po_amount_exceeded", severity: "high", title: "Invoice exceeds purchase order", detail: `Invoice total ${fields.currency ?? ""} ${fields.total.toFixed(2)} exceeds PO ${purchaseOrder.po_number} amount ${purchaseOrder.currency} ${purchaseOrder.amount.toFixed(2)}.`,
          evidence: [comparisonEvidence("Invoice total", `${fields.currency ?? ""} ${fields.total.toFixed(2)}`, `PO ${purchaseOrder.po_number} amount`, `${purchaseOrder.currency} ${purchaseOrder.amount.toFixed(2)}`, "mismatch")],
          reviewReason: "Reconcile the billed amount with the authorized PO and obtain documented approval for any change.",
        });
      }
      if (purchaseOrder.status !== "open") {
        exceptions.push({ code: "po_not_open", severity: "medium", title: "Purchase order is not open", detail: `Purchase order ${purchaseOrder.po_number} has status “${purchaseOrder.status}”.` });
      }
    }
  }

  if (fields.invoiceNumber && fields.vendorName) {
    const currentVendorName = normalizeName(fields.vendorName);
    const currentVendorNames = (vendor
      ? [vendor.name, ...parseStoredObject<string[]>(vendor.aliases_json, [])]
      : [fields.vendorName]).map(normalizeName).filter(Boolean);
    const currentVendorVerified = Boolean(currentVendorName && currentVendorNames.includes(currentVendorName));
    const currentInvoiceNumber = normalizeName(fields.invoiceNumber);
    const sameVendor = (other: InvoiceFields) => {
      const normalizedVendor = normalizeName(other.vendorName);
      return currentVendorVerified && normalizedVendor !== "" && currentVendorNames.includes(normalizedVendor);
    };
    const exact = currentInvoiceNumber && currentVendorVerified ? existing.find((candidate) => {
      const priorInvoiceNumber = normalizeName(candidate.fields?.invoiceNumber);
      return Boolean(candidate.id && candidate.fields && priorInvoiceNumber && sameVendor(candidate.fields) && priorInvoiceNumber === currentInvoiceNumber);
    }) : undefined;
    if (exact?.fields) {
      exceptions.push({
        code: "duplicate_invoice", severity: "high", title: "Possible duplicate invoice",
        detail: `Normalized vendor and invoice number match prior record ${exact.id}. Date and amount comparisons are shown as evidence.`,
        evidence: duplicateEvidence(fields, exact.fields, exact.id),
        reviewReason: "Compare both source documents and confirm whether they are the same payable obligation before approval.",
      });
    } else if (currentInvoiceNumber && currentVendorVerified) {
      const near = existing.find((candidate) => {
        const other = candidate.fields;
        if (!candidate.id || !other || !sameVendor(other)) return false;
        const numberNear = invoiceNumbersNear(fields.invoiceNumber, other.invoiceNumber);
        const dateNear = datesWithinDays(fields.issueDate, other.issueDate, 1);
        const amountMatch = amountsMatch(fields.total, other.total, fields.currency, other.currency);
        const dateAndAmountMatch = datesWithinDays(fields.issueDate, other.issueDate, 0) && amountMatch;
        return (numberNear && (dateNear || amountMatch)) || dateAndAmountMatch;
      });
      if (near?.fields) {
        exceptions.push({
          code: "near_duplicate_invoice", severity: "high", title: "Possible near-duplicate invoice",
          detail: `Vendor and multiple invoice signals match prior record ${near.id}. Review the field comparison before deciding.`,
          evidence: duplicateEvidence(fields, near.fields, near.id),
          reviewReason: "Compare the source invoice with the prior record and confirm whether they are the same payable obligation before approval.",
        });
      }
    }
  }

  return deduplicateExceptions(exceptions);
}

export function recommendationFor(exceptions: ExceptionFlag[]): string {
  if (exceptions.some((item) => item.severity === "high")) return "Escalate for manager review";
  if (exceptions.length) return "Request information before approval";
  return "Ready for human review";
}

export function routeFor(exceptions: ExceptionFlag[]): "processed" | "escalated" {
  return exceptions.length ? "escalated" : "processed";
}

export function countInvoices(invoices: Array<Pick<InvoiceRecord, "status">>): InvoiceCounts {
  const counts: InvoiceCounts = { pending: 0, processed: 0, escalated: 0 };
  for (const invoice of invoices) {
    if (invoice.status === "pending") counts.pending += 1;
    else if (invoice.status === "escalated" || invoice.status === "needs_information") counts.escalated += 1;
    else counts.processed += 1;
  }
  return counts;
}

export function keyFieldsConfidence(confidence: FieldConfidence): number {
  const required: (keyof InvoiceFields)[] = ["vendorName", "invoiceNumber", "purchaseOrderNumber", "issueDate", "dueDate", "currency", "subtotal", "taxAmount", "total"];
  const values = required.map((key) => confidence[key] ?? 0.5);
  return Math.round(Math.min(...values) * 100);
}

export function keyLabel(key: keyof InvoiceFields): string {
  const labels: Record<keyof InvoiceFields, string> = {
    vendorName: "vendor name",
    vendorTaxId: "vendor tax ID",
    invoiceNumber: "invoice number",
    purchaseOrderNumber: "purchase order number",
    issueDate: "issue date",
    dueDate: "due date",
    currency: "currency",
    subtotal: "subtotal",
    taxAmount: "tax amount",
    total: "total",
    bankLast4: "bank account ending",
    description: "description",
  };
  return labels[key];
}

function deduplicateExceptions(exceptions: ExceptionFlag[]): ExceptionFlag[] {
  return [...new Map(exceptions.map((item) => [item.code, item])).values()];
}
