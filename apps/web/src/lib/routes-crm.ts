import { randomBytes } from "node:crypto";
import { z } from "zod";
import { Filter } from "mongodb";
import { route, body, audit, scoped, pageArgs, dateRange, searchRegex, Ctx, Doc } from "./api";
import { HttpError } from "./core";
import { text, opt, email, phone, gstin, stateCode, date, money, ref, percent, hsn } from "./fields";

export const STAGES = ["new", "contacted", "quoted", "negotiation", "won", "lost"] as const;

export interface Resource {
  name: string; label: string; perm: string; write: string;
  schema: z.ZodObject; search: string[]; sort: string[]; filters: string[];
  /** field -> collection; referenced records must belong to the same company */
  refs?: Record<string, string>;
  /** [collection, field] pairs that block deletion */
  usedBy?: [string, string][];
  /** rules that depend on more than one record; existingId is set on update */
  check?: (c: Ctx, data: Record<string, unknown>, existingId?: string) => Promise<void>;
  /** extra related data for a single record */
  detail?: (c: Ctx, row: Doc) => Promise<Record<string, unknown>>;
  prepare?: (data: Record<string, unknown>, existingId?: string) => Record<string, unknown>;
  decorate?: (c: Ctx, rows: Doc[]) => Promise<unknown[]>;
}

export async function names(c: Ctx, col: string, ids: unknown[]) {
  const s = await scoped(c, col);
  const rows = await s.find({ _id: { $in: ids.filter(Boolean) as string[] } }).toArray();
  return new Map(rows.map((r) => [r._id, r.name as string]));
}
const withNames = (pairs: [string, string, string][]) => async (c: Ctx, rows: Doc[]) => {
  const maps = await Promise.all(pairs.map(([field, col]) => names(c, col, rows.map((r) => r[field]))));
  return rows.map((r) => Object.assign({}, r, ...pairs.map(([field, , as], i) => ({ [as]: maps[i].get(r[field]) ?? "" }))));
};

const contact = z.strictObject({ name: text(), role: opt(), phone, email, primary: z.boolean().default(false) });

const resources: Resource[] = [
  {
    name: "customers", label: "Customer", perm: "crm:read", write: "crm:write",
    schema: z.strictObject({ name: text(), email, phone, gstin, legalName: opt(), gstRegisteredOn: z.union([z.literal(""), date]).default(""), gstStatus: opt(30), city: opt(), stateCode, address: opt(400), shippingAddress: opt(400), tags: z.array(text(30)).max(10).default([]), contacts: z.array(contact).max(20).default([]) }),
    search: ["name", "gstin", "email", "city"], sort: ["name", "city"], filters: ["city"],
    usedBy: [["deals", "customerId"], ["followups", "customerId"], ["documents", "partyId"]],
    decorate: async (c, rows) => {
      const ids = rows.map((r) => r._id);
      const deals = await (await scoped(c, "deals")).find({ customerId: { $in: ids }, stage: { $nin: ["won", "lost"] } }).toArray();
      const inv = await (await scoped(c, "documents")).find({ type: "invoice", partyId: { $in: ids }, status: { $nin: ["draft", "cancelled"] } }).sort({ date: -1 }).toArray();
      return rows.map((r) => {
        const mine = inv.filter((i) => i.partyId === r._id);
        return { ...r, openDeals: deals.filter((d) => d.customerId === r._id).length, lastInvoice: mine[0] ? { date: mine[0].date, totalPaise: mine[0].totalPaise } : null, lifetimePaise: mine.reduce((s, i) => s + i.totalPaise, 0) };
      });
    },
  },
  {
    name: "deals", label: "Deal", perm: "crm:read", write: "crm:write",
    schema: z.strictObject({ title: text(), customerId: ref.default(""), leadName: opt(), value: money, stage: z.enum(STAGES), ownerId: ref.default(""), notes: opt(1000) }),
    search: ["title", "leadName"], sort: ["title", "valuePaise", "stage"], filters: ["stage", "customerId", "ownerId"],
    refs: { customerId: "customers", ownerId: "users" },
    usedBy: [["followups", "dealId"], ["documents", "dealId"]],
    check: async (c, d, existingId) => {
      if (!existingId) return;
      const linked = await (await scoped(c, "documents")).get({ dealId: existingId });
      if (linked && linked.partyId !== d.customerId) throw new HttpError(409, "This deal has documents, so its customer cannot change");
    },
    prepare: ({ value, ...d }) => ({ ...d, valuePaise: Math.round((value as number) * 100) }),
    // each deal shows its paper trail: quotation, proforma and invoice made for it
    decorate: async (c, rows) => {
      const named = (await withNames([["customerId", "customers", "customerName"], ["ownerId", "users", "ownerName"]])(c, rows)) as Doc[];
      const docs = await (await scoped(c, "documents")).find({ dealId: { $in: rows.map((r) => r._id) }, active: { $ne: false } }).sort({ createdAt: 1 }).toArray();
      return named.map((r) => ({ ...r, docs: docs.filter((d) => d.dealId === r._id).map((d) => ({ id: d._id, type: d.type, number: d.number, status: d.status, totalPaise: d.totalPaise, paidPaise: d.paidPaise ?? 0 })) }));
    },
  },
  {
    name: "followups", label: "Follow-up", perm: "crm:read", write: "crm:write",
    schema: z.strictObject({ type: z.enum(["call", "email", "site_visit", "meeting"]), note: text(500), customerId: ref.default(""), dealId: ref.default(""), dueDate: date, dueTime: z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/).default(""), ownerId: ref.default(""), done: z.boolean().default(false) }),
    search: ["note"], sort: ["dueDate", "type"], filters: ["type", "ownerId", "customerId", "dealId", "done"],
    refs: { customerId: "customers", dealId: "deals", ownerId: "users" },
    check: async (c, d) => {
      if (!d.dealId) return;
      const deal = await (await scoped(c, "deals")).must(d.dealId as string, {}, "Deal");
      if (deal.customerId && d.customerId && deal.customerId !== d.customerId) throw new HttpError(422, "Please check the highlighted fields", [{ field: "dealId", message: "This deal belongs to another customer" }]);
      d.customerId ||= deal.customerId;
    },
    decorate: async (c, rows) => {
      const out = await withNames([["customerId", "customers", "customerName"], ["ownerId", "users", "ownerName"]])(c, rows);
      const deals = await (await scoped(c, "deals")).find({ _id: { $in: rows.map((r) => r.dealId).filter(Boolean) } }).toArray();
      return out.map((r: any) => ({ ...r, dealTitle: deals.find((d) => d._id === r.dealId)?.title ?? "" }));
    },
  },
  {
    name: "vendors", label: "Vendor", perm: "purchase:read", write: "purchase:write",
    schema: z.strictObject({ name: text(), email, phone, gstin, legalName: opt(), gstRegisteredOn: z.union([z.literal(""), date]).default(""), gstStatus: opt(30), city: opt(), stateCode, address: opt(400) }),
    search: ["name", "gstin", "city"], sort: ["name", "city"], filters: ["city"], usedBy: [["documents", "partyId"]],
  },
  {
    name: "warehouses", label: "Warehouse", perm: "stock:read", write: "stock:write",
    schema: z.strictObject({ name: text(), city: opt(), address: opt(300) }),
    search: ["name", "city"], sort: ["name"], filters: [], usedBy: [["stockmoves", "warehouseId"], ["stockmoves", "toWarehouseId"]],
    detail: async (c, row) => {
      const bal = await (await scoped(c, "balances")).find({ warehouseId: row._id, qtyMilli: { $gt: 0 } }).toArray();
      const items = await (await scoped(c, "items")).find({ _id: { $in: bal.map((b) => b.itemId) } }).toArray();
      return { stock: bal.map((b) => { const i = items.find((x) => x._id === b.itemId); return { id: b.itemId, name: i?.name ?? "", unit: i?.unit ?? "", qty: b.qtyMilli / 1000 }; }) };
    },
  },
  {
    name: "items", label: "Stock item", perm: "stock:read", write: "stock:write",
    schema: z.strictObject({ name: text(), sku: z.string().trim().max(40).optional(), hsn: z.string().trim().regex(/^\d{4,8}$/, "HSN/SAC code is required (4 to 8 digits)"), unit: text(12), rate: money.default(0), taxRate: percent, reorderLevel: z.number().min(0).max(1e7).default(0) }),
    search: ["name", "sku"], sort: ["name", "sku"], filters: [], usedBy: [["stockmoves", "itemId"], ["documents", "lines.itemId"]],
    // the stock code is kept internally for lookups and exports: made automatically, never typed
    prepare: ({ sku, ...d }, existingId) => (sku ? { ...d, sku } : existingId ? d : { ...d, sku: `ITM-${randomBytes(4).toString("hex").toUpperCase()}` }),
    detail: async (c, row) => {
      const bal = await (await scoped(c, "balances")).find({ itemId: row._id, qtyMilli: { $gt: 0 } }).toArray();
      const wh = await names(c, "warehouses", bal.map((b) => b.warehouseId));
      return { stock: bal.map((b) => ({ id: b.warehouseId, name: wh.get(b.warehouseId) ?? "", unit: row.unit, qty: b.qtyMilli / 1000 })) };
    },
    decorate: async (c, rows) => {
      const bal = await (await scoped(c, "balances")).find({ itemId: { $in: rows.map((r) => r._id) } }).toArray();
      const wh = await names(c, "warehouses", bal.map((b) => b.warehouseId));
      return rows.map((r) => {
        const mine = bal.filter((b) => b.itemId === r._id);
        const onHand = mine.reduce((s, b) => s + b.qtyMilli, 0) / 1000;
        const where = mine.filter((b) => b.qtyMilli !== 0).map((b) => ({ id: b.warehouseId, name: wh.get(b.warehouseId) ?? "", qty: b.qtyMilli / 1000 }));
        return { ...r, onHand, where, low: onHand <= r.reorderLevel };
      });
    },
  },
];

async function checkRefs(c: Ctx, r: Resource, data: Record<string, unknown>) {
  for (const [field, col] of Object.entries(r.refs ?? {}))
    if (data[field]) {
      const found = await (await scoped(c, col)).get({ _id: data[field] as string });
      if (!found) throw new HttpError(422, "Please check the highlighted fields", [{ field, message: "Not found" }]);
    }
}

export function registerResources(list: Resource[]) {
for (const r of list) {
  const out = async (c: Ctx, rows: Doc[]) => (r.decorate ? r.decorate(c, rows) : rows);

  route("GET", r.name, r.perm, async (c) => {
    const s = await scoped(c, r.name);
    const p = pageArgs(c.query, r.sort);
    const and: Filter<Doc>[] = [];
    const q = c.query.get("q");
    if (q) and.push({ $or: r.search.map((f) => ({ [f]: searchRegex(q) })) } as Filter<Doc>);
    for (const f of r.filters) {
      const v = c.query.get(f);
      if (v) and.push({ [f]: ["done", "published"].includes(f) ? v === "true" : v } as Filter<Doc>);
    }
    const range = r.name === "followups" ? dateRange(c.query, "dueDate") : dateRange(c.query, r.name === "deals" ? "updatedAt" : "createdAt", true);
    if (range) and.push(range as Filter<Doc>);
    const filter = and.length ? { $and: and } : {};
    const rows = await s.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).toArray();
    return { items: await out(c, rows), total: await s.count(filter), page: p.page, limit: p.limit };
  });

  route("GET", `${r.name}/:id`, r.perm, async (c) => {
    const row = await (await scoped(c, r.name)).must(c.params.id, {}, r.label);
    const [shown] = (await out(c, [row])) as Doc[];
    return r.detail ? { ...shown, ...(await r.detail(c, row)) } : shown;
  });

  const parse = async (c: Ctx, existingId?: string) => {
    const data = (await body(c, r.schema as z.ZodType<Record<string, unknown>>));
    await checkRefs(c, r, data);
    await r.check?.(c, data, existingId);
    return r.prepare ? r.prepare(data, existingId) : data;
  };

  route("POST", r.name, r.write, async (c) => {
    const d = await (await scoped(c, r.name)).insert(await parse(c));
    await audit(c, `${r.name}.created`, r.name, d._id);
    return d;
  });

  route("PUT", `${r.name}/:id`, r.write, async (c) => {
    const s = await scoped(c, r.name);
    await s.must(c.params.id, {}, r.label);
    const d = await s.update({ _id: c.params.id }, await parse(c, c.params.id));
    await audit(c, `${r.name}.updated`, r.name, c.params.id);
    return d;
  });

  route("DELETE", `${r.name}/:id`, r.write, async (c) => {
    const s = await scoped(c, r.name);
    await s.must(c.params.id, {}, r.label);
    for (const [col, field] of r.usedBy ?? [])
      if (await (await scoped(c, col)).get({ [field]: c.params.id }))
        throw new HttpError(409, `This ${r.label.toLowerCase()} is in use and cannot be deleted`);
    await s.remove({ _id: c.params.id });
    await audit(c, `${r.name}.deleted`, r.name, c.params.id);
    return { ok: true };
  });
}
}
registerResources(resources);

// people who can own deals and follow-ups (no emails or roles exposed)
route("GET", "people", "crm:read", async (c) => ({ items: (await (await scoped(c, "users")).find({ active: true }).toArray()).map((u) => ({ _id: u._id, name: u.name })) }));

export { stateCode };

/** The client journey, built from clients and their quotations, proformas and invoices. Nothing is entered by hand. */
route("GET", "pipeline", "crm:read", async (c) => {
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(c.query.get(k) ?? "") ? c.query.get(k)! : "");
  const from = day("from"), to = day("to");
  const lo = from ? new Date(`${from}T00:00:00+05:30`).getTime() : 0, hi = to ? new Date(`${to}T23:59:59.999+05:30`).getTime() : Infinity;
  const inRange = (t: Date | string | undefined) => { const x = t ? new Date(t).getTime() : 0; return x >= lo && x <= hi; };
  const customers = await (await scoped(c, "customers")).find().limit(2000).toArray();
  const seeDocs = c.permissions.includes("sales:read");
  const docs = seeDocs ? await (await scoped(c, "documents")).find({ type: { $in: ["quotation", "proforma", "invoice"] }, active: { $ne: false } }).sort({ createdAt: 1 }).limit(3000).toArray() : [];
  const byId = new Map(docs.map((d) => [d._id, d]));
  const rootOf = (d: Doc): string => { let x = d, n = 0; while (x.sourceId && byId.has(x.sourceId) && n++ < 5) x = byId.get(x.sourceId)!; return x._id; };
  const chains = new Map<string, Doc[]>();
  for (const d of docs) { const r = rootOf(d); chains.set(r, [...(chains.get(r) ?? []), d]); }
  const name = new Map(customers.map((x) => [x._id, x.name]));
  const items: unknown[] = [];
  const withDocs = new Set<string>();
  for (const [root, list] of chains) {
    const last = (t: string) => [...list].reverse().find((d) => d.type === t);
    const q = last("quotation"), pi = last("proforma"), inv = last("invoice");
    const stage = inv ? (inv.status === "paid" ? "paid" : "invoiced") : pi && pi.status !== "rejected" ? "proforma" : (pi ?? q)?.status === "rejected" ? "lost" : "quoted";
    const activity = list.reduce((m, d) => Math.max(m, new Date(d.updatedAt ?? d.createdAt).getTime()), 0);
    const partyId = list[0].partyId as string;
    withDocs.add(partyId);
    if (!inRange(new Date(activity))) continue;
    const head = inv ?? pi ?? q!;
    items.push({ key: root, customerId: partyId, customerName: list[0].partyName ?? name.get(partyId) ?? "", stage, valuePaise: head.totalPaise, duePaise: inv ? inv.totalPaise - (inv.paidPaise ?? 0) : 0, activity,
      docs: list.map((d) => ({ id: d._id, type: d.type, number: d.number, status: d.status, totalPaise: d.totalPaise, paidPaise: d.paidPaise ?? 0 })) });
  }
  for (const cu of customers) if (!withDocs.has(cu._id) && inRange(cu.createdAt)) items.push({ key: cu._id, customerId: cu._id, customerName: cu.name, stage: "new", valuePaise: 0, duePaise: 0, activity: new Date(cu.createdAt).getTime(), docs: [] });
  (items as { activity: number }[]).sort((a, b) => b.activity - a.activity);
  return { items: items.slice(0, 300), total: items.length };
});
