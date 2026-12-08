import {
  recommendationFor,
  routeFor,
  validateInvoice,
  type FieldConfidence,
  type InvoiceFields,
  type PurchaseOrderRecord,
  type VendorRecord,
} from "../src/domain";

const invoice: InvoiceFields = {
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
  description: "Quarterly design support (synthetic sample)",
};

const priorInvoice: InvoiceFields = {
  ...invoice,
  vendorName: "Oak & Ember Studio",
  invoiceNumber: "OES-2026-1043",
  issueDate: "2026-11-03",
};

const confidence: FieldConfidence = Object.fromEntries(Object.keys(invoice).map((field) => [field, 0.99]));
const vendor: VendorRecord = {
  vendor_id: "vendor-oak-ember",
  name: "Oak & Ember Studio",
  aliases_json: "[\"Oak and Ember Studio\"]",
  tax_id: "SYNTH-TAX-001",
  bank_last4: "8421",
  status: "active",
};
const purchaseOrder: PurchaseOrderRecord = {
  po_number: "PO-4102",
  vendor_id: vendor.vendor_id,
  amount: 600,
  currency: "USD",
  status: "open",
};

const exceptions = validateInvoice(invoice, confidence, vendor, purchaseOrder, [{ id: "synthetic-prior-001", fields: priorInvoice }]);
const nearDuplicate = exceptions.find((item) => item.code === "near_duplicate_invoice");
if (!nearDuplicate) throw new Error("Synthetic rehearsal did not detect the expected near duplicate.");

process.stdout.write(`${JSON.stringify({
  scope: "synthetic-only deterministic rehearsal; no network or AI inference",
  decision: "manager review required",
  route: routeFor(exceptions),
  recommendation: recommendationFor(exceptions),
  exception: nearDuplicate,
  paymentAction: "none",
}, null, 2)}\n`);
