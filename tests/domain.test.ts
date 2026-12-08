import { describe, expect, it } from "vitest";
import {
  aiResponseText,
  countInvoices,
  parseModelOutput,
  recommendationFor,
  routeFor,
  validateInvoice,
  type InvoiceFields,
  type VendorRecord,
  type PurchaseOrderRecord,
} from "../src/domain";

const vendor: VendorRecord = {
  vendor_id: "vendor-oak-ember",
  name: "Oak & Ember Studio",
  aliases_json: "[\"Oak and Ember Studio\"]",
  tax_id: "SYNTH-TAX-001",
  bank_last4: "8421",
  status: "active",
};

const po: PurchaseOrderRecord = {
  po_number: "PO-4102",
  vendor_id: "vendor-oak-ember",
  amount: 600,
  currency: "USD",
  status: "open",
};

const cleanFields: InvoiceFields = {
  vendorName: "Oak and Ember Studio",
  vendorTaxId: "SYNTH-TAX-001",
  invoiceNumber: "OES-2026-1042",
  purchaseOrderNumber: "PO-4102",
  issueDate: "2026-11-02",
  dueDate: "2026-12-02",
  currency: "USD",
  subtotal: 520,
  taxAmount: 41.6,
  total: 561.6,
  bankLast4: "8421",
  description: "Quarterly design support",
};

const highConfidence = Object.fromEntries(Object.keys(cleanFields).map((key) => [key, 0.96]));

describe("AI output validation", () => {
  it("reads model text from nested text content blocks", () => {
    expect(aiResponseText({ choices: [{ message: { content: [{ type: "text", text: "{\"fields\":{}}" }] } }] })).toBe("{\"fields\":{}}");
    expect(aiResponseText({ output: [{ content: [{ type: "output_text", text: "invoice fields" }] }] })).toBe("invoice fields");
    expect(JSON.parse(aiResponseText({ choices: [{ message: { content: { fields: { total: 42 }, confidence: { total: 0.9 } } } }] }))).toMatchObject({ fields: { total: 42 } });
  });

  it("parses a JSON object inside a fenced response and normalizes amounts", () => {
    const parsed = parseModelOutput(`\`\`\`json\n${JSON.stringify({ fields: { ...cleanFields, subtotal: "1,240.50" }, confidence: highConfidence })}\n\`\`\``);
    expect(parsed.fields.subtotal).toBe(1240.5);
    expect(parsed.fields.currency).toBe("USD");
    expect(parsed.confidence.total).toBe(0.96);
  });

  it("rejects a response without a JSON object", () => {
    expect(() => parseModelOutput("I could not read this invoice." )).toThrow("did not contain a JSON object");
  });
});

describe("deterministic invoice checks", () => {
  it("keeps processed and escalated dashboard counts mutually exclusive", () => {
    const counts = countInvoices([
      { status: "pending" },
      { status: "processed" },
      { status: "escalated" },
      { status: "approved" },
      { status: "needs_information" },
      { status: "rejected" },
    ]);
    expect(counts).toEqual({ pending: 1, processed: 3, escalated: 2 });
    expect(counts.pending + counts.processed + counts.escalated).toBe(6);
  });

  it("passes a matching vendor, open PO, and arithmetic total", () => {
    expect(validateInvoice(cleanFields, highConfidence, vendor, po, [])).toEqual([]);
  });

  it("flags a bank change, total discrepancy, and low-confidence field", () => {
    const fields = { ...cleanFields, bankLast4: "1907", total: 600 };
    const confidence = { ...highConfidence, total: 0.41 };
    const codes = validateInvoice(fields, confidence, vendor, po, []).map((item) => item.code);
    expect(codes).toContain("bank_change");
    expect(codes).toContain("total_mismatch");
    expect(codes).toContain("low_confidence_total");
  });

  it("flags a duplicate, a due date before issue, and a PO amount overrun", () => {
    const fields = { ...cleanFields, dueDate: "2026-10-31", total: 650 };
    const existing = [{ id: "prior-invoice", fields: cleanFields }];
    const codes = validateInvoice(fields, highConfidence, vendor, po, existing).map((item) => item.code);
    expect(codes).toContain("duplicate_invoice");
    expect(codes).toContain("due_before_issue");
    expect(codes).toContain("po_amount_exceeded");
  });

  it("routes any flagged invoice to escalation while leaving decisions to a human", () => {
    const flags = validateInvoice({ ...cleanFields, vendorName: "Unknown Supplier" }, highConfidence, null, null, []);
    expect(routeFor(flags)).toBe("escalated");
    expect(recommendationFor(flags)).toBe("Escalate for manager review");
  });
});
