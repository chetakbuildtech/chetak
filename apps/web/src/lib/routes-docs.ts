import { z } from "zod";
import { Filter, ClientSession } from "mongodb";
import { route, body, audit, scoped, pageArgs, dateRange, searchRegex, inTransaction, id, Ctx, Doc } from "./api";
import { mongo, HttpError } from "./core";
import { computeTotals, financialYear, todayIST, toPaise, toMilli, LineInput } from "./money";
import { text, opt, date, money, qty, percent, ref, stateCode, hsn } from "./fields";
import { buildPdf } from "./pdf";
import { readFile, saveFile } from "./storage";
import { moveStock } from "./routes-stock";

export const TYPES = {
  quotations: { type: "quotation", prefix: "QUO", label: "Quotation", read: "sales:read", write: "sales:write", party: "customers" },
  proformas: { type: "proforma", prefix: "PI", label: "Proforma invoice", read: "sales:read", write: "sales:write", party: "customers" },
  invoices: { type: "invoice", prefix: "INV", label: "Invoice", read: "sales:read", write: "sales:write", party: "customers" },
  "purchase-orders": { type: "purchase", prefix: "PO", label: "Purchase order", read: "purchase:read", write: "purchase:write", party: "vendors" },
} as const;
type Kind = (typeof TYPES)[keyof typeof TYPES];

/** Manual status changes. "issued" for invoices goes through its own endpoint so that it gets a number. */
const TRANSITIONS: Record<string, Record<string, string[]>> = {
  quotation: { draft: ["sent"], sent: ["accepted", "rejected"], accepted: [], rejected: [] },
  proforma: { draft: ["sent"], sent: ["accepted", "rejected"], accepted: [], rejected: [] },
  invoice: {},
  purchase: { draft: ["sent", "cancelled"], sent: ["cancelled"] },
};

const lineSchema = z.strictObject({ description: text(200), hsn, itemId: ref.nullable().default(null), unit: text(12), qty, rate: money, discount: percent.default(0), tax: percent });
const docSchema = z.strictObject({
  partyId: ref, dealId: ref.default(""), date, validUntil: z.union([date, z.literal("")]).default(""), dueDate: z.union([date, z.literal("")]).default(""), expectedDate: z.union([date, z.literal("")]).default(""),
  placeOfSupply: stateCode.optional(), terms: opt(3000), shippingAddress: opt(400), contact: opt(80), lines: z.array(lineSchema).min(1, "Add at least one line").max(100),
});

async function nextNumber(tenantId: string, prefix: string, on: string, session?: ClientSession) {
  const fy = financialYear(new Date(`${on}T12:00:00Z`));
  const r = await (await mongo()).db.collection<Doc>("counters").findOneAndUpdate({ _id: `${tenantId}:${prefix}:${fy}` }, { $inc: { n: 1 } }, { upsert: true, returnDocument: "after", session });
  return `${prefix}-${fy}-${String(r!.n).padStart(4, "0")}`;
}

const companyOf = async (c: Ctx) => (await (await mongo()).db.collection<Doc>("tenants").findOne({ _id: c.tenantId }))!;

async function prepare(c: Ctx, k: Kind) {
  const b = await body(c, docSchema);
  const party = await (await scoped(c, k.party)).get({ _id: b.partyId });
  if (!party) throw new HttpError(422, "Please check the highlighted fields", [{ field: "partyId", message: "Not found" }]);
  const items = await scoped(c, "items");
  for (const l of b.lines) if (l.itemId && !(await items.get({ _id: l.itemId }))) throw new HttpError(422, "A line refers to an unknown stock item");
  for (const f of ["validUntil", "dueDate", "expectedDate"] as const)
    if (b[f] && b[f] < b.date) throw new HttpError(422, "Please check the highlighted fields", [{ field: f, message: "Cannot be before the document date" }]);
  if (b.dealId) {
    const deal = k.type === "purchase" ? null : await (await scoped(c, "deals")).get({ _id: b.dealId });
    if (!deal || (deal.customerId && deal.customerId !== b.partyId)) throw new HttpError(422, "Please check the highlighted fields", [{ field: "dealId", message: "Not a deal of this customer" }]);
  }
  const company = await companyOf(c);
  const pos = b.placeOfSupply ?? party.stateCode;
  // For purchases the supply is from the vendor to us.
  const intra = k.type === "purchase" ? party.stateCode === company.stateCode : pos === company.stateCode;
  const { lines, ...head } = b;
  return { ...head, placeOfSupply: pos, partyName: party.name, ...computeTotals(lines as LineInput[], intra), lineCount: lines.length };
}

const present = (d: Doc) => {
  const open = d.type === "invoice" && ["issued", "partial"].includes(d.status);
  const expired = d.type === "quotation" && d.status === "sent" && d.validUntil && d.validUntil < todayIST();
  return { ...d, displayStatus: open && d.dueDate && d.dueDate < todayIST() ? "overdue" : expired ? "expired" : d.status, duePaise: d.type === "invoice" ? d.totalPaise - (d.paidPaise ?? 0) : undefined };
};

const newDoc = (k: Kind, data: Record<string, unknown>) => ({ ...data, type: k.type, status: "draft", active: true, ...(k.type === "invoice" ? { number: null, paidPaise: 0, tallyStatus: "pending" } : {}) });

for (const [slug, k] of Object.entries(TYPES)) {
  const one = async (c: Ctx) => (await scoped(c, "documents")).must(c.params.id, { type: k.type }, k.label);

  route("GET", slug, k.read, async (c) => {
    const s = await scoped(c, "documents");
    const p = pageArgs(c.query, ["number", "date", "totalPaise", "partyName", "dueDate"]);
    const and: Filter<Doc>[] = [{ type: k.type }];
    const q = c.query.get("q"), status = c.query.get("status"), party = c.query.get("partyId");
    if (q) and.push({ $or: [{ number: searchRegex(q) }, { partyName: searchRegex(q) }] });
    if (party) and.push({ partyId: party });
    const range = dateRange(c.query, "date");
    if (range) and.push(range as Filter<Doc>);
    if (status === "overdue") and.push({ status: { $in: ["issued", "partial"] }, dueDate: { $lt: todayIST(), $ne: "" } });
    else if (status === "expired") and.push({ status: "sent", validUntil: { $lt: todayIST(), $ne: "" } });
    else if (status) and.push({ status });
    const filter = { $and: and };
    return { items: (await s.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).toArray()).map(present), total: await s.count(filter), page: p.page, limit: p.limit };
  });

  route("GET", `${slug}/:id`, k.read, async (c) => {
    const d = await one(c);
    const payments = k.type === "invoice" ? await (await scoped(c, "payments")).find({ invoiceId: d._id }).sort({ date: 1 }).toArray() : undefined;
    return { ...present(d), payments };
  });

  route("POST", slug, k.write, async (c) => {
    const data = await prepare(c, k);
    const number = k.type === "invoice" ? null : await nextNumber(c.tenantId, k.prefix, data.date);
    const d = await (await scoped(c, "documents")).insert({ ...newDoc(k, data), number });
    // A quotation moves an early-stage deal forward and ties a lead to its customer.
    if (k.type === "quotation" && data.dealId)
      await (await scoped(c, "deals")).update({ _id: data.dealId, stage: { $in: ["new", "contacted"] } }, { stage: "quoted", customerId: data.partyId });
    // a quotation with no deal opens one, so every quotation shows up in the pipeline
    else if (k.type === "quotation") {
      const deal = await (await scoped(c, "deals")).insert({ title: `Quotation ${number}`, customerId: data.partyId, leadName: "", valuePaise: d.totalPaise, stage: "quoted", ownerId: c.user._id, notes: "Opened automatically from the quotation", quotationId: d._id, quotationNumber: number });
      await (await scoped(c, "documents")).update({ _id: d._id }, { dealId: deal._id });
      d.dealId = deal._id;
    }
    await audit(c, `${k.type}.created`, k.type, d._id);
    return present(d);
  });

  route("PUT", `${slug}/:id`, k.write, async (c) => {
    const d = await one(c);
    const data = await prepare(c, k);
    // a quotation or proforma that was already sent (or turned down) can be revised; it goes back to draft until it is sent again
    const revisable = ["quotation", "proforma"].includes(k.type) ? ["draft", "sent", "rejected"] : ["draft"];
    if (!revisable.includes(d.status)) throw new HttpError(409, d.status === "accepted" ? "An accepted document cannot be edited" : "Only drafts can be edited");
    const revised = d.status !== "draft";
    const out = await (await scoped(c, "documents")).update({ _id: d._id, status: d.status }, { ...data, ...(revised ? { status: "draft", revision: (d.revision ?? 0) + 1, revisedFrom: d.status } : {}) });
    if (!out) throw new HttpError(409, "This document changed while you were editing it. Reload and try again");
    if (k.type === "quotation" && out.dealId) await (await scoped(c, "deals")).update({ _id: out.dealId, quotationId: out._id }, { valuePaise: out.totalPaise });
    await audit(c, revised ? `${k.type}.revised` : `${k.type}.updated`, k.type, d._id);
    return present(out);
  });

  route("DELETE", `${slug}/:id`, k.write, async (c) => {
    const d = await one(c);
    const r = await (await scoped(c, "documents")).remove({ _id: d._id, status: "draft" });
    if (!r.deletedCount) throw new HttpError(409, "Only drafts can be deleted");
    await audit(c, `${k.type}.deleted`, k.type, d._id, { number: d.number });
    return { ok: true };
  });

  route("POST", `${slug}/:id/status`, k.write, async (c) => {
    const { status } = await body(c, z.strictObject({ status: z.enum(["sent", "accepted", "rejected", "cancelled"]) }));
    const d = await one(c);
    if (!TRANSITIONS[k.type][d.status]?.includes(status)) throw new HttpError(409, `Cannot change from ${d.status} to ${status}`);
    const out = await (await scoped(c, "documents")).update({ _id: d._id, status: d.status }, { status });
    if (!out) throw new HttpError(409, "This record changed. Reload and try again.");
    if (k.type === "quotation" && d.dealId && ["accepted", "rejected"].includes(status)) await (await scoped(c, "deals")).update({ _id: d.dealId }, { stage: status === "accepted" ? "won" : "lost" });
    await audit(c, `${k.type}.${status}`, k.type, d._id);
    return present(out);
  });

  route("GET", `${slug}/:id/pdf`, k.read, async (c) => {
    const d = await one(c);
    const final = d.type === "invoice" && d.status !== "draft";
    // Issued invoices are stored once, so later company or customer edits do not change them.
    const path = `tenants/${c.tenantId}/invoices/${d._id}${d.status === "cancelled" ? "-cancelled" : ""}.pdf`;
    let file = final ? await readFile(path) : null;
    if (!file) {
      const company = await companyOf(c);
      const party = d.partySnapshot ?? (await (await scoped(c, k.party)).must(d.partyId, {}, "Customer"));
      const picture = async (p?: Doc) => { const data = p ? await readFile(p.path) : null; return data ? { data, type: p!.type as string } : null; };
      const from = d.companySnapshot ?? company;
      file = await buildPdf(d, from, party as Doc, await picture(from.logo), await picture(from.footer));
      if (final) await saveFile(path, file, "application/pdf");
    }
    return new Response(new Uint8Array(file), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `${c.query.get("download") ? "attachment" : "inline"}; filename="${d.number ?? "draft"}.pdf"`, "Cache-Control": "no-store" } });
  });
}

// quotation -> proforma or invoice, proforma -> invoice
for (const [from, to] of [["quotations", "proformas"], ["quotations", "invoices"], ["proformas", "invoices"]] as const) {
  const src = TYPES[from], dst = TYPES[to];
  route("POST", `${from}/:id/convert-to-${dst.type}`, dst.write, async (c) => {
    const s = await scoped(c, "documents");
    const d = await s.must(c.params.id, { type: src.type }, src.label);
    if (!["sent", "accepted"].includes(d.status)) throw new HttpError(409, "Mark it as sent or accepted first");
    // A chain (quotation, proforma, invoice) may be billed only once.
    if (await s.get({ type: dst.type, active: true, $or: [{ sourceId: d._id }, ...(dst.type === "invoice" && d.sourceId ? [{ sourceId: d.sourceId }] : [])] }))
      throw new HttpError(409, `A ${dst.label.toLowerCase()} was already made from this`);
    if (dst.type === "invoice" && src.type === "quotation" && (await s.get({ type: "proforma", sourceId: d._id, status: { $ne: "rejected" } })))
      throw new HttpError(409, "This quotation has a proforma invoice. Convert that instead.");
    const copy = Object.fromEntries(["partyId", "partyName", "dealId", "placeOfSupply", "terms", "shippingAddress", "contact", "lines", "lineCount", "subtotalPaise", "taxPaise", "cgstPaise", "sgstPaise", "igstPaise", "totalPaise"].map((f) => [f, d[f]]));
    const today = todayIST();
    const number = dst.type === "invoice" ? null : await nextNumber(c.tenantId, dst.prefix, today);
    const out = await s.insert({ ...newDoc(dst, copy), number, date: today, dueDate: "", validUntil: dst.type === "proforma" ? new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 864e5).toISOString().slice(0, 10) : "", expectedDate: "", sourceId: d._id, sourceNumber: d.number });
    await audit(c, `${src.type}.converted`, dst.type, out._id, { from: d.number });
    return present(out);
  });
}

const invoice = async (c: Ctx) => (await scoped(c, "documents")).must(c.params.id, { type: "invoice" }, "Invoice");

route("POST", "invoices/:id/issue", "sales:write", async (c) => {
  const d = await invoice(c);
  if (d.status !== "draft") throw new HttpError(409, "Already issued");
  if (d.totalPaise <= 0) throw new HttpError(409, "An invoice with a zero total cannot be issued");
  const noHsn = d.lines.filter((l: Doc) => !l.hsn).map((l: Doc) => l.description);
  if (noHsn.length) throw new HttpError(409, `Add an HSN/SAC code before issuing: ${noHsn.join(", ")}`);
  const company = await companyOf(c);
  const party = await (await scoped(c, "customers")).must(d.partyId, {}, "Customer");
  const out = await inTransaction(async (session) => {
    const s = await scoped(c, "documents", session);
    const number = await nextNumber(c.tenantId, "INV", d.date, session);
    const due = d.dueDate || new Date(Date.parse(`${d.date}T00:00:00Z`) + 30 * 864e5).toISOString().slice(0, 10);
    const r = await s.update({ _id: d._id, status: "draft" }, { number, status: "issued", dueDate: due, partySnapshot: party, companySnapshot: company });
    if (!r) throw new HttpError(409, "Already issued");
    return r;
  });
  await audit(c, "invoice.issued", "invoice", d._id, { number: out.number });
  return present(out);
});

route("POST", "invoices/:id/cancel", "sales:write", async (c) => {
  const { reason } = await body(c, z.strictObject({ reason: text(300) }));
  const d = await invoice(c);
  const out = await (await scoped(c, "documents")).update({ _id: d._id, status: "issued", paidPaise: 0, "lines.dispatchedMilli": { $exists: false } }, { status: "cancelled", cancelReason: reason, active: false });
  if (!out) throw new HttpError(409, "Only an issued invoice with no payments and no dispatched goods can be cancelled");
  await audit(c, "invoice.cancelled", "invoice", d._id, { reason });
  return present(out);
});

/** Applies a signed amount to an invoice. The status is derived from the new paid figure. */
async function applyPayment(c: Ctx, invoiceId: string, delta: number, session: ClientSession) {
  const s = await scoped(c, "documents", session);
  const inv = await s.must(invoiceId, { type: "invoice" }, "Invoice");
  if (!["issued", "partial", "paid"].includes(inv.status)) throw new HttpError(409, "Payments need an issued invoice");
  const paid = (inv.paidPaise ?? 0) + delta;
  if (paid > inv.totalPaise) throw new HttpError(422, "Please check the highlighted fields", [{ field: "amount", message: "More than the balance due" }]);
  await s.update({ _id: invoiceId }, { paidPaise: paid, status: paid === 0 ? "issued" : paid === inv.totalPaise ? "paid" : "partial", tallyStatus: "pending" });
}

route("POST", "invoices/:id/payments", "payments:write", async (c) => {
  const b = await body(c, z.strictObject({ amount: money.positive("Must be more than 0"), date, reference: opt(80), requestId: z.uuid() }));
  if (b.date > todayIST()) throw new HttpError(422, "Please check the highlighted fields", [{ field: "date", message: "Cannot be in the future" }]);
  const d = await invoice(c);
  await inTransaction(async (session) => {
    await applyPayment(c, d._id, toPaise(b.amount), session);
    // requestId makes a double click or retry harmless.
    await (await scoped(c, "payments", session)).insert({ _id: `${c.tenantId}:${b.requestId}`, invoiceId: d._id, amountPaise: toPaise(b.amount), date: b.date, reference: b.reference, by: c.user.name });
  });
  await audit(c, "payment.recorded", "invoice", d._id, { amount: b.amount });
  return present(await invoice(c));
});

route("DELETE", "invoices/:id/payments/:paymentId", "payments:write", async (c) => {
  const d = await invoice(c);
  await inTransaction(async (session) => {
    const payments = await scoped(c, "payments", session);
    const p = await payments.must(c.params.paymentId, { invoiceId: d._id }, "Payment");
    await applyPayment(c, d._id, -p.amountPaise, session);
    await payments.remove({ _id: p._id });
  });
  await audit(c, "payment.removed", "invoice", d._id);
  return present(await invoice(c));
});

// Tally is not connected. This records what the accountant did by hand.
route("POST", "invoices/:id/tally", "payments:write", async (c) => {
  const { status } = await body(c, z.strictObject({ status: z.enum(["pending", "synced", "failed"]) }));
  const d = await invoice(c);
  if (d.status === "draft") throw new HttpError(409, "Issue the invoice first");
  await (await scoped(c, "documents")).update({ _id: d._id }, { tallyStatus: status });
  await audit(c, "invoice.tally", "invoice", d._id, { status });
  return { ok: true };
});

route("POST", "purchase-orders/:id/receive", "purchase:write", async (c) => {
  const b = await body(c, z.strictObject({ warehouseId: ref, lines: z.array(z.strictObject({ index: z.number().int().min(0), qty })).min(1) }));
  if (new Set(b.lines.map((l) => l.index)).size !== b.lines.length) throw new HttpError(422, "Each line can appear once");
  if (!(await (await scoped(c, "warehouses")).get({ _id: b.warehouseId }))) throw new HttpError(422, "Warehouse not found");
  const out = await inTransaction(async (session) => {
    const s = await scoped(c, "documents", session);
    const po = await s.must(c.params.id, { type: "purchase" }, "Purchase order");
    if (!["sent", "partial"].includes(po.status)) throw new HttpError(409, "Only a sent purchase order can be received");
    const lines = po.lines.map((l: Doc) => ({ ...l }));
    for (const r of b.lines) {
      const l = lines[r.index];
      if (!l) throw new HttpError(422, "Unknown line");
      const got = (l.receivedMilli ?? 0) + toMilli(r.qty);
      if (got > l.qtyMilli) throw new HttpError(422, `Cannot receive more than ordered for ${l.description}`);
      l.receivedMilli = got;
      if (l.itemId) await moveStock(c, session, { itemId: l.itemId, warehouseId: b.warehouseId, deltaMilli: toMilli(r.qty), kind: "in", note: "Goods received", sourceType: "purchase", sourceId: po._id, sourceNumber: po.number });
    }
    const done = lines.every((l: Doc) => (l.receivedMilli ?? 0) === l.qtyMilli);
    return s.update({ _id: po._id }, { lines, status: done ? "received" : "partial" });
  });
  await audit(c, "purchase.received", "purchase", c.params.id);
  return present(out!);
});

// Goods leave in trips, so stock drops on dispatch, not when the invoice is issued.
route("POST", "invoices/:id/dispatch", "stock:write", async (c) => {
  const b = await body(c, z.strictObject({ warehouseId: ref, vehicle: opt(40), lines: z.array(z.strictObject({ index: z.number().int().min(0), qty })).min(1) }));
  if (new Set(b.lines.map((l) => l.index)).size !== b.lines.length) throw new HttpError(422, "Each line can appear once");
  if (!(await (await scoped(c, "warehouses")).get({ _id: b.warehouseId }))) throw new HttpError(422, "Warehouse not found");
  await inTransaction(async (session) => {
    const s = await scoped(c, "documents", session);
    const inv = await s.must(c.params.id, { type: "invoice" }, "Invoice");
    if (!["issued", "partial", "paid"].includes(inv.status)) throw new HttpError(409, "Issue the invoice before dispatching goods");
    const lines = inv.lines.map((l: Doc) => ({ ...l }));
    for (const r of b.lines) {
      const l = lines[r.index];
      if (!l?.itemId) throw new HttpError(422, "Only stock item lines can be dispatched");
      const sent = (l.dispatchedMilli ?? 0) + toMilli(r.qty);
      if (sent > l.qtyMilli) throw new HttpError(422, `Cannot dispatch more than invoiced for ${l.description}`);
      l.dispatchedMilli = sent;
      await moveStock(c, session, { itemId: l.itemId, warehouseId: b.warehouseId, deltaMilli: -toMilli(r.qty), kind: "out", note: b.vehicle ? `Vehicle ${b.vehicle}` : "Goods dispatched", sourceType: "invoice", sourceId: inv._id, sourceNumber: inv.number });
    }
    await s.update({ _id: inv._id }, { lines });
  });
  await audit(c, "invoice.dispatched", "invoice", c.params.id);
  return present(await invoice(c));
});

export { id };
