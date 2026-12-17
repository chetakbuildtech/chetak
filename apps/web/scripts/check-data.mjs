// Read-only health check of the links between collections.
//   node --env-file=.env.local scripts/check-data.mjs
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI);
await client.connect();
const db = client.db(process.env.MONGODB_DB || "chetak");
const all = async (n) => db.collection(n).find().toArray();
const names = ["tenants", "users", "customers", "vendors", "deals", "followups", "items", "warehouses", "balances", "stockmoves", "documents", "payments"];
const data = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await all(n)])));
const index = Object.fromEntries(names.map((n) => [n, new Map(data[n].map((d) => [d._id, d]))]));
const problems = [];

function link(from, row, field, to, value = row[field]) {
  if (!value) return;
  const target = index[to].get(value);
  if (!target) problems.push(`${from} ${row._id}: ${field} points to a missing record in ${to}`);
  else if (to !== "tenants" && target.tenantId !== row.tenantId) problems.push(`${from} ${row._id}: ${field} points to another company`);
}
for (const n of names.slice(1)) for (const r of data[n]) link(n, r, "tenantId", "tenants");
for (const d of data.deals) { link("deals", d, "customerId", "customers"); link("deals", d, "ownerId", "users"); }
for (const f of data.followups) { link("followups", f, "customerId", "customers"); link("followups", f, "dealId", "deals"); link("followups", f, "ownerId", "users"); }
for (const d of data.documents) {
  link("documents", d, "partyId", d.type === "purchase" ? "vendors" : "customers");
  link("documents", d, "dealId", "deals");
  link("documents", d, "sourceId", "documents");
  for (const l of d.lines) link("documents", d, "lines.itemId", "items", l.itemId);
  const sum = d.lines.reduce((s, l) => s + l.amountPaise, 0);
  if (sum !== d.totalPaise) problems.push(`documents ${d.number}: total does not match its lines`);
  if (d.type === "invoice") {
    const paid = data.payments.filter((p) => p.invoiceId === d._id).reduce((s, p) => s + p.amountPaise, 0);
    if (paid !== d.paidPaise) problems.push(`invoice ${d.number}: paid amount does not match its payments`);
  }
}
for (const p of data.payments) link("payments", p, "invoiceId", "documents");
const expected = new Map();
const add = (k, v) => expected.set(k, (expected.get(k) ?? 0) + v);
for (const m of data.stockmoves) {
  link("stockmoves", m, "itemId", "items"); link("stockmoves", m, "warehouseId", "warehouses"); link("stockmoves", m, "toWarehouseId", "warehouses"); link("stockmoves", m, "sourceId", "documents");
  add(`${m.itemId}|${m.warehouseId}`, m.deltaMilli);
  if (m.toWarehouseId) add(`${m.itemId}|${m.toWarehouseId}`, -m.deltaMilli);
}
for (const b of data.balances) {
  const k = `${b.itemId}|${b.warehouseId}`;
  if ((expected.get(k) ?? 0) !== b.qtyMilli) problems.push(`balance ${k}: does not match its stock movements`);
  expected.delete(k);
}
for (const [k, v] of expected) if (v !== 0) problems.push(`stock movements ${k} have no balance record`);

await client.close();
console.log(problems.length ? problems.join("\n") : `Data check passed: ${data.documents.length} documents, ${data.stockmoves.length} stock movements, all links consistent.`);
process.exit(problems.length ? 1 : 0);
