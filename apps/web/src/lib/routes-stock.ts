import { z } from "zod";
import { ClientSession } from "mongodb";
import { route, body, audit, scoped, pageArgs, inTransaction, id, Ctx, Doc } from "./api";
import { HttpError, mongo } from "./core";
import { qty, ref, opt } from "./fields";
import { toMilli, todayIST } from "./money";

interface Move { itemId: string; warehouseId: string; deltaMilli: number; kind: string; note: string; toWarehouseId?: string; sourceType?: string; sourceId?: string; sourceNumber?: string }

async function adjust(c: Ctx, session: ClientSession, itemId: string, warehouseId: string, delta: number) {
  const b = await scoped(c, "balances", session);
  const cur = await b.get({ itemId, warehouseId });
  if ((cur?.qtyMilli ?? 0) + delta < 0) throw new HttpError(409, "Not enough stock in that warehouse");
  if (cur) await b.update({ _id: cur._id }, {}, { qtyMilli: delta });
  else await b.insert({ itemId, warehouseId, qtyMilli: delta });
}

export async function moveStock(c: Ctx, session: ClientSession, m: Move) {
  await adjust(c, session, m.itemId, m.warehouseId, m.deltaMilli);
  if (m.toWarehouseId) await adjust(c, session, m.itemId, m.toWarehouseId, -m.deltaMilli);
  return (await scoped(c, "stockmoves", session)).insert({ ...m, by: c.user.name, date: todayIST() });
}

route("GET", "stock/moves", "stock:read", async (c) => {
  const s = await scoped(c, "stockmoves");
  const p = pageArgs(c.query, []);
  const itemId = c.query.get("itemId");
  const kind = c.query.get("kind");
  const filter = { ...(itemId ? { itemId } : {}), ...(kind ? { kind } : {}) };
  const rows = await s.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).toArray();
  const items = await (await scoped(c, "items")).find({ _id: { $in: rows.map((r) => r.itemId) } }).toArray();
  const wh = await (await scoped(c, "warehouses")).find().toArray();
  const name = (list: Doc[], i?: string) => list.find((x) => x._id === i)?.name ?? "";
  return { items: rows.map((r) => ({ ...r, itemName: name(items, r.itemId), warehouseName: name(wh, r.warehouseId), toWarehouseName: name(wh, r.toWarehouseId), qty: r.deltaMilli / 1000 })), total: await s.count(filter), page: p.page, limit: p.limit };
});

const moveBody = z.strictObject({ kind: z.enum(["in", "out", "transfer"]), itemId: ref, warehouseId: ref, toWarehouseId: ref.default(""), qty, note: opt(300) });

async function checkMove(c: Ctx, b: z.infer<typeof moveBody>) {
  if (!(await (await scoped(c, "items")).get({ _id: b.itemId }))) throw new HttpError(422, "Stock item not found");
  const wh = await scoped(c, "warehouses");
  if (!(await wh.get({ _id: b.warehouseId }))) throw new HttpError(422, "Warehouse not found");
  if (b.kind === "transfer" && (b.toWarehouseId === b.warehouseId || !(await wh.get({ _id: b.toWarehouseId })))) throw new HttpError(422, "Choose a different destination warehouse");
}
const asMove = (b: z.infer<typeof moveBody>): Move => {
  const q = toMilli(b.qty);
  return { itemId: b.itemId, warehouseId: b.warehouseId, deltaMilli: b.kind === "in" ? q : -q, kind: b.kind, note: b.note, ...(b.kind === "transfer" ? { toWarehouseId: b.toWarehouseId } : {}) };
};
/** undoes the effect of a recorded movement on the balances */
async function reverse(c: Ctx, session: ClientSession, m: Doc) {
  await adjust(c, session, m.itemId, m.warehouseId, -m.deltaMilli);
  if (m.toWarehouseId) await adjust(c, session, m.itemId, m.toWarehouseId, m.deltaMilli);
}
async function manual(c: Ctx) {
  const m = await (await scoped(c, "stockmoves")).must(c.params.id, {}, "Stock transaction");
  if (m.sourceType) throw new HttpError(409, `This movement came from ${m.sourceNumber ?? "a document"}. Change it from that document`);
  return m;
}

route("GET", "stock/moves/:id", "stock:read", async (c) => (await scoped(c, "stockmoves")).must(c.params.id, {}, "Stock transaction"));

route("POST", "stock/moves", "stock:write", async (c) => {
  const b = await body(c, moveBody);
  await checkMove(c, b);
  const m = await inTransaction((session) => moveStock(c, session, asMove(b)));
  await audit(c, "stock.moved", "stockmove", m._id);
  return m;
});

route("PUT", "stock/moves/:id", "stock:write", async (c) => {
  const old = await manual(c);
  const b = await body(c, moveBody);
  await checkMove(c, b);
  const m = asMove(b);
  const out = await inTransaction(async (session) => {
    await reverse(c, session, old);
    await adjust(c, session, m.itemId, m.warehouseId, m.deltaMilli);
    if (m.toWarehouseId) await adjust(c, session, m.itemId, m.toWarehouseId, -m.deltaMilli);
    // a transfer that becomes in or out must lose its destination
    return (await (await mongo()).db.collection<Doc>("stockmoves").findOneAndUpdate({ _id: c.params.id, tenantId: c.tenantId }, { $set: { ...m, updatedAt: new Date() }, ...(m.toWarehouseId ? {} : { $unset: { toWarehouseId: "" } }) }, { session, returnDocument: "after" }))!;
  });
  await audit(c, "stock.edited", "stockmove", c.params.id);
  return out;
});

route("DELETE", "stock/moves/:id", "stock:write", async (c) => {
  const old = await manual(c);
  await inTransaction(async (session) => { await reverse(c, session, old); await (await scoped(c, "stockmoves", session)).remove({ _id: old._id }); });
  await audit(c, "stock.deleted", "stockmove", c.params.id);
  return { ok: true };
});

route("GET", "dashboard", "dashboard:read", async (c) => {
  const can = async (name: string) => scoped(c, name);
  const docs = await can("documents");
  const open = await docs.find({ type: "invoice", status: { $in: ["issued", "partial"] } }).toArray();
  const deals = await (await can("deals")).find({ stage: { $nin: ["won", "lost"] } }).toArray();
  const items = await (await can("items")).find().toArray();
  const bal = await (await can("balances")).find().toArray();
  const low = items.map((i) => ({ name: i.name, unit: i.unit, onHand: bal.filter((b) => b.itemId === i._id).reduce((s, b) => s + b.qtyMilli, 0) / 1000, reorderLevel: i.reorderLevel })).filter((i) => i.onHand <= i.reorderLevel);
  const week = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  return {
    outstandingPaise: open.reduce((s, i) => s + i.totalPaise - i.paidPaise, 0),
    outstandingCount: open.length,
    overdueCount: open.filter((i) => i.dueDate < todayIST()).length,
    pipelinePaise: deals.reduce((s, d) => s + d.valuePaise, 0),
    openDeals: deals.length,
    followupsDue: await (await can("followups")).count({ done: false, dueDate: { $lte: week } }),
    customers: await (await can("customers")).count(),
    lowStock: low.slice(0, 10),
  };
});
export { id };
