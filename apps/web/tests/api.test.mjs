import { test, before, after, describe } from "node:test";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE_URL;
const PW = "Test-password-123";

function totp(secret, offset = 0) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join("");
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const h = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2)))).update(msg).digest();
  return String((h.readUInt32BE(h[h.length - 1] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}

async function call(path, { method = "GET", body, token, headers = {} } = {}) {
  const res = await fetch(`${BASE}/api/v1/${path}`, { method, headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, headers: res.headers, body: type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}
const client = (token) => {
  const make = (method) => async (path, body, expect) => {
    const r = await call(path, { method, body: body ?? (method === "POST" ? {} : undefined), token });
    const want = expect ?? (method === "POST" ? 201 : 200);
    assert.equal(r.status, want, `${method} ${path} -> ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`);
    return r.body;
  };
  return { get: (p, e) => make("GET")(p, undefined, e), post: make("POST"), put: make("PUT"), patch: make("PATCH"), del: (p, e) => make("DELETE")(p, undefined, e), token };
};
const login = async (email, password = PW) => {
  const r = await call("auth/login", { method: "POST", body: { email, password }, headers: { "x-client": "android" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { ...client(r.body.accessToken), refreshToken: r.body.refreshToken };
};
const enable2fa = async (c) => {
  const { secret } = await c.post("auth/2fa/setup");
  await c.post("auth/2fa/verify", { code: totp(secret) });
  return secret;
};

let dev, A, B, devSecret;
const roles = {};
const ids = {};
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const future = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
const line = (description, qty, rate, discount = 0, tax = 18, itemId = null) => ({ description, itemId, hsn: "2523", unit: "BAG", qty, rate, discount, tax });

before(async () => {
  execFileSync("node", ["scripts/create-developer.mjs"], { env: { ...process.env, DEVELOPER_EMAIL: "dev@chetak.test", DEVELOPER_PASSWORD: PW } });
});

describe("accounts, tenants and sign-in", () => {
  test("developer must set up two-factor before doing anything", async () => {
    dev = await login("dev@chetak.test");
    await dev.get("platform/tenants", 403);
    devSecret = await enable2fa(dev);
    assert.equal((await dev.get("platform/tenants")).total, 0);
  });
  test("developer creates two companies; super admins enable two-factor", async () => {
    for (const [name, mail] of [["Lucid Concrete Pvt Ltd", "admin@a.test"], ["Other Traders", "admin@b.test"]])
      ids[mail] = (await dev.post("platform/tenants", { name, stateCode: "08", gstin: "08AAAAA0000A1Z5", adminName: "Admin", adminEmail: mail, adminPassword: PW })).id;
    A = await login("admin@a.test"); B = await login("admin@b.test");
    await A.get("customers", 403);
    A.secret = await enable2fa(A); await enable2fa(B);
    await A.get("customers");
  });
  test("developer cannot read a company's business data", async () => {
    for (const p of ["customers", "invoices", "users", "dashboard", "audit"]) await dev.get(p, 403);
  });
  test("two-factor is enforced at sign-in and a code cannot be reused", async () => {
    const body = { email: "dev@chetak.test", password: PW };
    const none = await call("auth/login", { method: "POST", body });
    assert.equal(none.status, 401); assert.equal(none.body.details.totpRequired, true);
    const code = totp(devSecret, 1);
    assert.equal((await call("auth/login", { method: "POST", body: { ...body, code } })).status, 200);
    assert.equal((await call("auth/login", { method: "POST", body: { ...body, code } })).status, 401);
  });
  test("bad input and wrong password are refused without saying which", async () => {
    const a = await call("auth/login", { method: "POST", body: { email: "nobody@a.test", password: "x" } });
    const b = await call("auth/login", { method: "POST", body: { email: "admin@a.test", password: "x" } });
    assert.equal(a.status, 401); assert.equal(a.body.error, b.body.error);
    assert.equal((await call("auth/login", { method: "POST", body: { email: { $ne: "" }, password: "x" } })).status, 422);
  });
  test("sign-in is rate limited", async () => {
    let last;
    for (let i = 0; i < 9; i++) last = await call("auth/login", { method: "POST", body: { email: "brute@a.test", password: "x" } });
    assert.equal(last.status, 429);
  });
  test("one account for each role", async () => {
    for (const role of ["MANAGER", "SALES", "ACCOUNTS", "VIEWER"]) {
      const email = `${role.toLowerCase()}@a.test`;
      await A.post("users", { name: role, email, role, password: PW });
      roles[role] = await login(email);
    }
    await A.post("users", { name: "Dup", email: "sales@a.test", role: "SALES", password: PW }, 409);
    await A.post("users", { name: "Weak", email: "w@a.test", role: "SALES", password: "short" }, 422);
    await A.post("users", { name: "Evil", email: "e@a.test", role: "DEVELOPER", password: PW }, 422);
  });
});

describe("transport and session security", () => {
  test("browser sign-in uses httpOnly cookies, needs CSRF token, and rejects other origins", async () => {
    const r = await call("auth/login", { method: "POST", body: { email: "viewer@a.test", password: PW } });
    assert.equal(r.status, 200);
    assert.equal(r.body.accessToken, undefined); assert.equal(r.body.refreshToken, undefined);
    const set = r.headers.getSetCookie();
    for (const n of ["at=", "rt="]) assert.match(set.find((c) => c.startsWith(n)), /HttpOnly.*SameSite=strict/i);
    const cookie = set.map((c) => c.split(";")[0]).join("; ");
    assert.equal((await call("auth/me", { headers: { cookie } })).status, 200);
    assert.equal((await call("auth/logout", { method: "POST", body: {}, headers: { cookie } })).status, 403);
    const csrf = cookie.match(/csrf=([^;]+)/)[1];
    assert.equal((await call("auth/logout", { method: "POST", body: {}, headers: { cookie, "x-csrf-token": csrf, origin: "https://evil.example" } })).status, 403);
    assert.equal((await call("auth/logout", { method: "POST", body: {}, headers: { cookie, "x-csrf-token": csrf } })).status, 200);
    assert.equal((await call("auth/me", { headers: { cookie } })).status, 401);
  });
  test("refresh tokens rotate and reuse ends the session", async () => {
    const s = await login("viewer@a.test");
    const refresh = (refreshToken) => call("auth/refresh", { method: "POST", body: { refreshToken }, headers: { "x-client": "android" } });
    const one = await refresh(s.refreshToken);
    assert.equal(one.status, 200); assert.notEqual(one.body.refreshToken, s.refreshToken);
    assert.equal((await refresh(s.refreshToken)).status, 401);
    assert.equal((await refresh(one.body.refreshToken)).status, 401);
    assert.equal((await call("auth/me", { token: one.body.accessToken })).status, 401);
  });
  test("security headers are set and nothing is public", async () => {
    const r = await call("customers");
    assert.equal(r.status, 401);
    const page = await fetch(`${BASE}/login`);
    for (const h of ["strict-transport-security", "content-security-policy", "x-content-type-options", "x-frame-options"]) assert.ok(page.headers.get(h), h);
    assert.equal((await call("customers", { token: "not.a.token" })).status, 401);
  });
});

describe("CRM records", () => {
  test("create, read, search, update and delete every record type", async () => {
    const base = { customers: { name: "Rajlaxmi Builders", email: "contact@rajlaxmi.in", phone: "+91 98280 44120", gstin: "08AAACR1234M1Z5", city: "Jodhpur", stateCode: "08" },
      vendors: { name: "Shree Cement Ltd", city: "Beawar", stateCode: "08" },
      warehouses: { name: "Boranada", city: "Jodhpur" },
      items: { name: "OPC 53 Grade Cement", sku: "OPC53", hsn: "2523", unit: "BAG", rate: 380, taxRate: 18, reorderLevel: 100 } };
    for (const [name, data] of Object.entries(base)) {
      const made = await A.post(name, data);
      ids[name] = made._id;
      assert.equal((await A.get(`${name}/${made._id}`)).name, data.name);
      assert.equal((await A.get(`${name}?q=${encodeURIComponent(data.name.slice(0, 4))}`)).total, 1);
      await A.put(`${name}/${made._id}`, { ...data, name: `${data.name} (edited)` });
      assert.match((await A.get(`${name}/${made._id}`)).name, /edited/);
      await A.put(`${name}/${made._id}`, data);
      const temp = await A.post(name, { ...data, name: "Temporary", ...(name === "items" ? { sku: "TMP" } : {}) });
      await A.del(`${name}/${temp._id}`);
      await A.get(`${name}/${temp._id}`, 404);
    }
    const noRate = await A.post("items", { name: "No rate item", hsn: "3824", unit: "KG", taxRate: 18 });
    assert.equal(noRate.rate, 0);
    assert.match(noRate.sku, /^ITM-[0-9A-F]{8}$/);
    await A.post("items", { name: "No hsn", unit: "KG", taxRate: 18 }, 422);
    await A.del(`items/${noRate._id}`);
    await A.post("items", base.items, 409);
    ids.warehouse2 = (await A.post("warehouses", { name: "Pali Road" }))._id;
  });
  test("contacts, deals through every stage, follow-ups", async () => {
    const c = await A.get(`customers/${ids.customers}`);
    await A.put(`customers/${ids.customers}`, { name: c.name, email: c.email, phone: c.phone, gstin: c.gstin, city: c.city, stateCode: c.stateCode, tags: ["priority"], contacts: [{ name: "Deepak Kothari", role: "Purchase Manager", primary: true }] });
    assert.equal((await A.get(`customers/${ids.customers}`)).contacts[0].name, "Deepak Kothari");
    const deal = { title: "Phase 2 tower", customerId: ids.customers, value: 920000, stage: "new" };
    const d = await A.post("deals", deal);
    for (const stage of ["contacted", "quoted", "negotiation", "lost", "won"]) await A.put(`deals/${d._id}`, { ...deal, stage });
    assert.equal((await A.get("deals?stage=won")).items[0].customerName, "Rajlaxmi Builders");
    const f = { type: "call", note: "Confirm quantity", customerId: ids.customers, dueDate: today, dueTime: "11:00" };
    const made = await A.post("followups", f);
    assert.equal((await A.get("followups?done=false")).total, 1);
    await A.put(`followups/${made._id}`, { ...f, done: true });
    assert.equal((await A.get("followups?done=false")).total, 0);
    ids.deals = d._id; ids.followups = made._id;
    await A.del(`customers/${ids.customers}`, 409);
  });
  test("field validation names the field", async () => {
    const r = await A.post("customers", { name: "", email: "bad", phone: "abc", gstin: "123", stateCode: "8" }, 422);
    assert.deepEqual(new Set(r.details.map((d) => d.field)), new Set(["name", "email", "phone", "gstin", "stateCode"]));
    await A.post("customers", { name: "X", stateCode: "08", tenantId: ids["admin@b.test"] }, 422);
    await A.post("deals", { title: "x", value: -1, stage: "new" }, 422);
    await A.post("followups", { type: "call", note: "x", dueDate: "2026-02-30" }, 422);
  });
  test("search text is not treated as a pattern", async () => assert.equal((await A.get(`customers?q=${encodeURIComponent(".*(a+)+$")}`)).total, 0));
});

describe("sales documents", () => {
  const quote = () => ({ partyId: ids.customers, date: today, validUntil: future, terms: "Payment within 30 days.", lines: [line("OPC 53 Grade Cement", 500, 380, 0, 18, ids.items), line("Admixture Type G", 200, 210, 5)] });
  test("server calculates totals (the mockup examples)", async () => {
    const q = await A.post("quotations", quote());
    assert.equal(q.subtotalPaise, 22990000); assert.equal(q.taxPaise, 4138200); assert.equal(q.totalPaise, 27128200);
    assert.equal(q.cgstPaise, 2069100); assert.equal(q.sgstPaise, 2069100); assert.equal(q.igstPaise, 0);
    assert.match(q.number, /^QUO-\d{4}-\d{2}-0001$/);
    ids.quotations = q._id;
    const pi = await A.post("proformas", { partyId: ids.customers, date: today, lines: [line("Cement", 1500, 380, 2), line("Rebar", 400, 58)] });
    assert.equal(pi.totalPaise, 68652400); ids.proformas = pi._id;
    const inter = await A.post("quotations", { ...quote(), placeOfSupply: "27" });
    assert.equal(inter.igstPaise, inter.taxPaise); assert.equal(inter.cgstPaise, 0);
    await A.del(`quotations/${inter._id}`);
  });
  test("clients cannot send their own totals", async () => A.post("quotations", { ...quote(), totalPaise: 1 }, 422));
  test("numbers stay unique when many people save at once", async () => {
    const made = await Promise.all(Array.from({ length: 12 }, () => A.post("quotations", quote())));
    assert.equal(new Set(made.map((m) => m.number)).size, 12);
  });
  test("edit drafts only; status flow; expiry", async () => {
    const q = ids.quotations;
    await A.put(`quotations/${q}`, quote());
    await A.post(`quotations/${q}/convert-to-proforma`, {}, 409);
    await A.post(`quotations/${q}/status`, { status: "accepted" }, 409);
    await A.post(`quotations/${q}/status`, { status: "sent" });
    await A.del(`quotations/${q}`, 409);
    // a sent quotation can be revised: it returns to draft with a revision number, keeps its number, and must be sent again
    const sentNo = (await A.get(`quotations/${q}`)).number;
    const rev = await A.put(`quotations/${q}`, quote());
    assert.equal(rev.status, "draft"); assert.equal(rev.revision, 1); assert.equal(rev.number, sentNo);
    await A.post(`quotations/${q}/status`, { status: "sent" });
    await A.post(`quotations/${q}/status`, { status: "accepted" });
    await A.put(`quotations/${q}`, quote(), 409);
    const old = await A.post("quotations", { ...quote(), date: "2025-01-01", validUntil: "2025-02-01" });
    await A.post(`quotations/${old._id}/status`, { status: "sent" });
    assert.equal((await A.get(`quotations/${old._id}`)).displayStatus, "expired");
    assert.match(old.number, /^QUO-2024-25-/);
    await A.post(`quotations/${old._id}/status`, { status: "rejected" });
    // the pipeline is built from clients and documents, with nothing to enter by hand
    const nowIST = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const j = await A.get(`pipeline?from=${nowIST}&to=${nowIST}`);
    const mine = j.items.find((x) => x.docs.some((d) => d.id === old._id));
    assert.ok(mine, "quotation appears on its own"); assert.equal(mine.stage, "lost");
    assert.ok(j.items.some((x) => x.stage === "new" || x.stage === "quoted"));
    assert.equal((await A.get("pipeline?from=2001-01-01&to=2001-01-02")).items.length, 0);
    // a client with no paperwork shows as a new client on the day it was added
    const fresh = await A.post("customers", { name: "Journey Test Client", stateCode: "08" });
    const j2 = await A.get(`pipeline?from=${nowIST}&to=${nowIST}`);
    const f2 = j2.items.find((x) => x.customerId === fresh._id);
    assert.ok(f2, "new client appears on its own"); assert.equal(f2.stage, "new"); assert.deepEqual(f2.docs, []);
  });
  test("quotation to proforma to invoice, billed only once", async () => {
    const pi = await A.post(`quotations/${ids.quotations}/convert-to-proforma`);
    assert.equal(pi.totalPaise, 27128200);
    await A.post(`quotations/${ids.quotations}/convert-to-proforma`, {}, 409);
    await A.post(`quotations/${ids.quotations}/convert-to-invoice`, {}, 409);
    await A.post(`proformas/${pi._id}/status`, { status: "sent" });
    const inv = await A.post(`proformas/${pi._id}/convert-to-invoice`);
    assert.equal(inv.status, "draft"); assert.equal(inv.number, null);
    await A.post(`proformas/${pi._id}/convert-to-invoice`, {}, 409);
    ids.invoices = inv._id;
  });
  test("issue, pay in parts, overpay refused, double click safe, remove payment", async () => {
    const i = `invoices/${ids.invoices}`;
    const pay = (amount, requestId = randomUUID()) => ({ amount, date: today, reference: "UTR1", requestId });
    await A.post(`${i}/payments`, pay(1), 409);
    const issued = await A.post(`${i}/issue`);
    assert.match(issued.number, /^INV-\d{4}-\d{2}-0001$/);
    await A.post(`${i}/issue`, {}, 409);
    await A.put(i, quote(), 409); await A.del(i, 409);
    const first = pay(100000);
    assert.equal((await A.post(`${i}/payments`, first)).status, "partial");
    await A.post(`${i}/payments`, first, 409);
    assert.equal((await A.get(i)).paidPaise, 10000000);
    await A.post(`${i}/payments`, pay(999999), 422);
    await A.post(`${i}/cancel`, { reason: "x" }, 409);
    const paid = await A.post(`${i}/payments`, pay(171282));
    assert.equal(paid.status, "paid"); assert.equal(paid.duePaise, 0);
    const list = (await A.get(i)).payments;
    await A.del(`${i}/payments/${encodeURIComponent(list[1]._id)}`);
    assert.equal((await A.get(i)).status, "partial");
    await A.post(`${i}/tally`, { status: "synced" });
    assert.equal((await A.get(i)).tallyStatus, "synced");
  });
  test("payments made at the same moment cannot exceed the total", async () => {
    const d = await A.post("invoices", { partyId: ids.customers, date: today, lines: [line("x", 1, 100, 0, 0)] });
    await A.post(`invoices/${d._id}/issue`);
    const res = await Promise.all(Array.from({ length: 5 }, () => call(`invoices/${d._id}/payments`, { method: "POST", token: A.token, body: { amount: 60, date: today, requestId: randomUUID() } })));
    assert.equal(res.filter((r) => r.status === 201).length, 1);
    assert.equal((await A.get(`invoices/${d._id}`)).paidPaise, 6000);
  });
  test("overdue and cancel", async () => {
    const d = await A.post("invoices", { partyId: ids.customers, date: "2026-01-05", dueDate: "2026-02-05", lines: [line("x", 1, 100)] });
    await A.post(`invoices/${d._id}/issue`);
    assert.equal((await A.get("invoices?status=overdue")).total, 1);
    assert.equal((await A.post(`invoices/${d._id}/cancel`, { reason: "Wrong rate" })).status, "cancelled");
    assert.equal((await A.get("invoices?status=overdue")).total, 0);
  });
  test("PDF for every document type, and an issued invoice does not change later", async () => {
    for (const [slug, id] of [["quotations", ids.quotations], ["proformas", ids.proformas], ["invoices", ids.invoices]]) {
      const r = await call(`${slug}/${id}/pdf`, { token: A.token });
      assert.equal(r.status, 200); assert.equal(r.body.subarray(0, 5).toString(), "%PDF-");
    }
    const before = (await call(`invoices/${ids.invoices}/pdf`, { token: A.token })).body;
    await A.patch("company", { name: "Renamed Ltd", stateCode: "08", taxRates: [0, 18] });
    assert.ok(before.equals((await call(`invoices/${ids.invoices}/pdf`, { token: A.token })).body));
  });
});

describe("purchasing and stock", () => {
  const move = (kind, qty, extra = {}) => ({ kind, itemId: ids.items, warehouseId: ids.warehouses, qty, ...extra });
  const onHand = async () => (await A.get(`items/${ids.items}`)).onHand;
  test("purchase order: partial then full receipt adds stock", async () => {
    const po = await A.post("purchase-orders", { partyId: ids.vendors, date: today, expectedDate: future, lines: [line("Cement", 1000, 300, 0, 18, ids.items)] });
    ids["purchase-orders"] = po._id;
    assert.match(po.number, /^PO-/);
    const rec = (qty) => ({ warehouseId: ids.warehouses, lines: [{ index: 0, qty }] });
    await A.post(`purchase-orders/${po._id}/receive`, rec(10), 409);
    await A.post(`purchase-orders/${po._id}/status`, { status: "sent" });
    assert.equal((await A.post(`purchase-orders/${po._id}/receive`, rec(400))).status, "partial");
    await A.post(`purchase-orders/${po._id}/receive`, rec(601), 422);
    assert.equal((await A.post(`purchase-orders/${po._id}/receive`, rec(600))).status, "received");
    assert.equal(await onHand(), 1000);
    assert.equal((await call(`purchase-orders/${po._id}/pdf`, { token: A.token })).status, 200);
  });
  test("stock in, out, transfer; never below zero", async () => {
    await A.post("stock/moves", move("in", 50.5));
    await A.post("stock/moves", move("out", 0.5));
    await A.post("stock/moves", move("transfer", 200, { toWarehouseId: ids.warehouse2 }));
    assert.equal(await onHand(), 1050);
    await A.post("stock/moves", move("out", 5000), 409);
    await A.post("stock/moves", move("transfer", 1, { toWarehouseId: ids.warehouses }), 422);
    const res = await Promise.all(Array.from({ length: 4 }, () => call("stock/moves", { method: "POST", token: A.token, body: move("out", 500) })));
    assert.equal(res.filter((r) => r.status === 201).length, 1);
    assert.equal(await onHand(), 550);
    await A.del(`items/${ids.items}`, 409);
    await A.del(`warehouses/${ids.warehouse2}`, 409);
    assert.ok((await A.get("stock/moves")).total >= 5);
    // edit and delete of manual movements keep the balances right
    const before = await onHand();
    const m = await A.post("stock/moves", move("in", 20));
    assert.equal(await onHand(), before + 20);
    await A.put(`stock/moves/${m._id}`, move("in", 12));
    assert.equal(await onHand(), before + 12);
    assert.equal((await A.get(`stock/moves/${m._id}`)).deltaMilli, 12000);
    await A.put(`stock/moves/${m._id}`, move("out", 2));
    assert.equal(await onHand(), before - 2);
    await A.put(`stock/moves/${m._id}`, move("out", 99999), 409);
    assert.equal(await onHand(), before - 2, "a refused edit changes nothing");
    await A.del(`stock/moves/${m._id}`);
    assert.equal(await onHand(), before);
    await A.get(`stock/moves/${m._id}`, 404);
    const kinds = (await A.get("stock/moves?kind=out")).items;
    assert.ok(kinds.length > 0 && kinds.every((x) => x.kind === "out"));
  });
});

describe("one company can never touch another's data", () => {
  test("lists are empty and every record returns not found", async () => {
    for (const n of ["customers", "deals", "followups", "vendors", "warehouses", "items", "quotations", "proformas", "invoices", "purchase-orders"]) {
      assert.equal((await B.get(n)).total, 0, n);
      await B.get(`${n}/${ids[n]}`, 404);
      await B.del(`${n}/${ids[n]}`, 404);
    }
    for (const n of ["quotations", "proformas", "invoices", "purchase-orders"]) await B.get(`${n}/${ids[n]}/pdf`, 404);
    for (const n of ["stock/moves", "audit"]) assert.ok(!(JSON.stringify(await B.get(n))).includes(ids.items), n);
    assert.equal((await B.get("users")).total, 1);
    assert.equal((await B.get("dashboard")).customers, 0);
  });
  test("cannot write to, or link to, the other company's records", async () => {
    await B.put(`customers/${ids.customers}`, { name: "hijack", stateCode: "08" }, 404);
    await B.post("deals", { title: "x", customerId: ids.customers, value: 1, stage: "new" }, 422);
    await B.post("quotations", { partyId: ids.customers, date: today, lines: [line("x", 1, 1)] }, 422);
    await B.post("stock/moves", { kind: "in", itemId: ids.items, warehouseId: ids.warehouses, qty: 1 }, 422);
    await B.post(`invoices/${ids.invoices}/payments`, { amount: 1, date: today, requestId: randomUUID() }, 404);
    await B.post(`purchase-orders/${ids["purchase-orders"]}/receive`, { warehouseId: ids.warehouses, lines: [{ index: 0, qty: 1 }] }, 422);
    const mine = (await A.get("users?q=sales")).items[0];
    await B.patch(`users/${mine.id}`, { name: "x" }, 404);
    await B.del(`users/${mine.id}`, 404);
  });
});

describe("roles", () => {
  test("each role can only do its own work", async () => {
    const cust = { name: "Role check", stateCode: "08" };
    const { VIEWER: v, SALES: s, ACCOUNTS: acc, MANAGER: m } = roles;
    const viewer = await login("viewer@a.test");
    await viewer.get("customers"); await viewer.post("customers", cust, 403); await viewer.del(`customers/${ids.customers}`, 403); await viewer.get("users", 403);
    await s.post("customers", cust); await s.get("vendors", 403); await s.get("users", 403);
    await s.post(`invoices/${ids.invoices}/payments`, { amount: 1, date: today, requestId: randomUUID() }, 403);
    await acc.post("customers", cust, 403); await acc.post(`invoices/${ids.invoices}/payments`, { amount: 1, date: today, requestId: randomUUID() });
    await m.get("users"); await m.post("users", { name: "x", email: "x@a.test", role: "VIEWER", password: PW }, 403); await m.patch("company", {}, 403);
    for (const c of [v, s, acc, m]) await c.get("platform/tenants", 403);
  });
  test("last super admin is protected; deactivation and password reset sign the user out", async () => {
    const me = (await A.get("auth/me")).user;
    await A.patch(`users/${me.id}`, { active: false }, 409); await A.del(`users/${me.id}`, 409);
    const sales = (await A.get("users?q=sales@")).items[0];
    await A.patch(`users/${sales.id}`, { active: false });
    await roles.SALES.get("customers", 401);
    assert.equal((await call("auth/login", { method: "POST", body: { email: "sales@a.test", password: PW } })).status, 401);
  });
  test("changing password needs the current one", async () => {
    await roles.MANAGER.post("auth/password", { current: "wrong", next: "Another-pass-123" }, 422);
    await roles.MANAGER.post("auth/password", { current: PW, next: "Another-pass-123" });
    await login("manager@a.test", "Another-pass-123");
  });
});

describe("role management and username sign-in", () => {
  test("super admin changes what a role can do, effective at once", async () => {
    const acc = await login("accounts@a.test");
    await acc.get("purchase-orders");
    await A.put("roles/ACCOUNTS", { permissions: ["sales:read"] });
    await acc.get("purchase-orders", 403); await acc.get("quotations"); await acc.get("dashboard");
    await A.put("roles/ACCOUNTS", { permissions: ["crm:write"] });
    await acc.post("customers", { name: "By accounts", stateCode: "08" }); await acc.get("customers");
    await A.del("roles/ACCOUNTS");
    await acc.get("purchase-orders");
  });
  test("no one can raise their own access", async () => {
    await A.put("roles/ACCOUNTS", { permissions: ["users:write"] }, 422);
    await A.put("roles/SUPER_ADMIN", { permissions: [] }, 409);
    await A.put("roles/DEVELOPER", { permissions: [] }, 409);
    const viewer = await login("viewer@a.test");
    await viewer.put("roles/VIEWER", { permissions: ["crm:write"] }, 403);
  });
  test("one company's role changes do not affect another", async () => {
    await A.put("roles/VIEWER", { permissions: [] });
    assert.ok((await B.get("roles")).roles.find((r) => r.role === "VIEWER").permissions.includes("crm:read"));
    await A.del("roles/VIEWER");
  });
  test("sign in with a username, any letter case", async () => {
    await A.post("users", { name: "Site", email: "site@a.test", username: "SiteOffice", role: "VIEWER", password: PW });
    await login("SITEOFFICE");
    await B.post("users", { name: "Dup", email: "d@b.test", username: "siteoffice", role: "VIEWER", password: PW }, 409);
  });
});

describe("relations between modules", () => {
  test("lead to deal to quotation to invoice stays linked", async () => {
    const deal = await A.post("deals", { title: "Site B", customerId: ids.customers, value: 5000, stage: "new" });
    const f = await A.post("followups", { type: "call", note: "Price", dueDate: today, dealId: deal._id });
    assert.equal(f.customerId, ids.customers);
    const other = await A.post("customers", { name: "Someone else", stateCode: "08" });
    await A.post("followups", { type: "call", note: "x", dueDate: today, dealId: deal._id, customerId: other._id }, 422);
    await A.post("quotations", { partyId: other._id, dealId: deal._id, date: today, lines: [line("x", 1, 1)] }, 422);
    const q = await A.post("quotations", { partyId: ids.customers, dealId: deal._id, date: today, lines: [line("Cement", 10, 380, 0, 18, ids.items)] });
    assert.equal((await A.get(`deals/${deal._id}`)).stage, "quoted");
    await A.put(`deals/${deal._id}`, { title: "Site B", customerId: other._id, value: 5000, stage: "quoted" }, 409);
    await A.del(`deals/${deal._id}`, 409);
    await A.post(`quotations/${q._id}/status`, { status: "sent" });
    await A.post(`quotations/${q._id}/status`, { status: "accepted" });
    assert.equal((await A.get(`deals/${deal._id}`)).stage, "won");
    const inv = await A.post(`quotations/${q._id}/convert-to-invoice`);
    assert.equal(inv.dealId, deal._id); assert.equal(inv.sourceId, q._id);
    ids.linked = inv._id;
  });
  test("HSN code is required to issue an invoice", async () => {
    const d = await A.post("invoices", { partyId: ids.customers, date: today, lines: [{ ...line("Loading", 1, 100), hsn: "" }] });
    await A.post(`invoices/${d._id}/issue`, {}, 409);
    await A.del(`invoices/${d._id}`);
    await A.post("items", { name: "Bad", sku: "BAD", unit: "KG", rate: 1, taxRate: 18, hsn: "12" }, 422);
  });
  test("dispatch takes stock out, in trips, linked to the invoice", async () => {
    const i = `invoices/${ids.linked}`;
    const send = (qty) => ({ warehouseId: ids.warehouses, vehicle: "RJ19 1234", lines: [{ index: 0, qty }] });
    const before = (await A.get(`items/${ids.items}`)).onHand;
    await A.post(`${i}/dispatch`, send(1), 409);
    await A.post(`${i}/issue`);
    await A.post(`${i}/dispatch`, send(4));
    await A.post(`${i}/dispatch`, send(7), 422);
    await A.post(`${i}/cancel`, { reason: "x" }, 409);
    await A.post(`${i}/dispatch`, send(6));
    const item = await A.get(`items/${ids.items}`);
    assert.equal(item.onHand, before - 10);
    assert.equal(item.stock.reduce((s, x) => s + x.qty, 0), item.onHand);
    const moves = (await A.get(`stock/moves?itemId=${ids.items}&limit=100`)).items.filter((m) => m.sourceId === ids.linked);
    assert.equal(moves.length, 2);
    assert.ok((await A.get(`warehouses/${ids.warehouses}`)).stock.length >= 1);
    await B.post(`${i}/dispatch`, send(1), 422);
  });
  test("a user who owns work cannot be deleted", async () => {
    const u = (await A.get("users?q=viewer@")).items[0];
    await A.post("deals", { title: "Owned", value: 1, stage: "new", ownerId: u.id });
    await A.del(`users/${u.id}`, 409);
  });
});

describe("GST lookup", () => {
  let provider, calls = 0;
  before(async () => {
    provider = createServer((req, res) => {
      calls++;
      if (req.headers["x-api-key"] !== "test-key") { res.writeHead(401).end(); return; }
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: { lgnm: "UPSTATE FOODS LLP", tradeNam: "Upstate", sts: "Active", rgdt: "01/07/2017", ctb: "Limited Liability Partnership", pradr: { addr: { bno: "12", st: "MG Road", dst: "Pune", stcd: "Maharashtra", pncd: "411001" } } } }));
    });
    await new Promise((r) => provider.listen(3199, "127.0.0.1", r));
  });
  after(() => provider.close());
  test("fills business details, converts the date, and caches", async () => {
    const r = await A.get("gst/27aapfu0939f1zv");
    assert.equal(r.stateCode, "27"); assert.equal(r.pan, "AAPFU0939F");
    assert.equal(r.details.registeredOn, "2017-07-01"); assert.equal(r.details.city, "Pune");
    await A.get("gst/27AAPFU0939F1ZV");
    assert.equal(calls, 1);
    await A.post("customers", { name: "Upstate", gstin: r.gstin, legalName: r.details.legalName, gstRegisteredOn: r.details.registeredOn, gstStatus: r.details.status, stateCode: "27" });
  });
  test("a mistyped GSTIN is refused without calling the provider; viewers cannot look up", async () => {
    await A.get("gst/27AAPFU0939F1ZA", 422);
    await (await login("viewer@a.test")).get("gst/27AAPFU0939F1ZV", 403);
    assert.equal(calls, 1);
  });
});

describe("letterhead, shipping address and date filters", () => {
  test("bank details and IFSC are validated and kept", async () => {
    const c = await A.get("company");
    const body = { name: c.name, stateCode: c.stateCode, taxRates: c.taxRates, tagline: "Partner", msme: "UDYAM-RJ-1", bankName: "ICICI", bankAccountNumber: "683505603759", bankIfsc: "icic0006835", terms: "Payments: advance\nDelivery: 5 days" };
    await A.patch("company", body);
    assert.equal((await A.get("company")).bankIfsc, "ICIC0006835");
    await A.patch("company", { ...body, bankIfsc: "wrong" }, 422);
  });
  test("documents keep a shipping address and produce a PDF", async () => {
    const cust = await A.post("customers", { name: "Ship Co", stateCode: "08", address: "Alwar", shippingAddress: "High Court\nJodhpur" });
    const q = await A.post("quotations", { partyId: cust._id, date: "2026-05-10", shippingAddress: "Site 2", contact: "Agent", lines: [{ description: "Primer", unit: "Pack", qty: 1, rate: 100, tax: 18 }] });
    assert.equal(q.shippingAddress, "Site 2");
    await A.get(`quotations/${q._id}/pdf`);
  });
  test("a small JPEG letterhead still prints", async () => {
    // small files come out of a shared memory pool, which pdf-lib used to misread
    await A.post("company/footer", { data: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAIADwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmKKKK9I4wooooAKKKKACiiigD/9k=" });
    const id = (await A.get("quotations?limit=1")).items[0]._id;
    for (let i = 0; i < 5; i++) assert.equal((await call(`quotations/${id}/pdf`, { token: A.token })).status, 200);
  });
  test("from and to narrow a list by date", async () => {
    const may = await A.get("quotations?from=2026-05-10&to=2026-05-10");
    assert.equal(may.total, 1);
    assert.equal((await A.get("quotations?from=1990-01-01&to=1990-12-31")).total, 0);
    assert.equal((await A.get("customers?to=1990-12-31")).total, 0);
    assert.ok((await A.get("customers?from=2020-01-01")).total > 0);
  });
});

describe("company, dashboard, audit, suspension", () => {
  test("logo upload accepts images only", async () => {
    await A.post("company/logo", { data: Buffer.from("<svg onload=alert(1)>").toString("base64") }, 422);
    await A.post("company/logo", { data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" });
    assert.equal((await call("company/logo", { token: A.token })).headers.get("content-type"), "image/png");
    assert.equal((await call(`quotations/${ids.quotations}/pdf`, { token: A.token })).status, 200);
  });
  test("dashboard and audit", async () => {
    const d = await A.get("dashboard");
    assert.ok(d.outstandingPaise > 0 && d.customers >= 1);
    const actions = (await A.get("audit?limit=100")).items.map((a) => a.action);
    assert.ok(actions.length > 20);
    assert.ok(!JSON.stringify(await A.get("audit?limit=100")).includes(PW));
  });
  test("suspended company loses access at once", async () => {
    await dev.patch(`platform/tenants/${ids["admin@b.test"]}`, { status: "suspended" });
    await B.get("customers", 403);
    assert.equal((await call("auth/login", { method: "POST", body: { email: "admin@b.test", password: PW } })).status, 403);
  });
});

describe("public website", () => {
  let C;
  const page = async (p, headers = {}) => { const r = await fetch(`${BASE}${p}`, { headers }); return { status: r.status, text: await r.text() }; };
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  test("nothing is shown until the company publishes", async () => {
    assert.equal((await page("/site")).status, 404);
    const front = await fetch(`${BASE}/`, { redirect: "manual" });
    assert.ok(front.status >= 300 && front.status < 400 && front.headers.get("location").endsWith("/login"), "front door goes to sign-in while unpublished");
    assert.equal((await call("public/image/hero")).status, 404);
    const s = await A.get("site");
    assert.equal(s.content.published, false);
    assert.ok(s.content.hero.title.length > 5, "sample wording is offered");
  });
  test("only people with website permission can edit it", async () => {
    for (const role of ["MANAGER", "SALES", "VIEWER"]) { await A.post("users", { name: role, email: `site${role.toLowerCase()}@a.test`, role, password: PW }); roles[role] = await login(`site${role.toLowerCase()}@a.test`); }
    const s = await A.get("site");
    await roles.SALES.get("site", 403);
    await roles.SALES.put("site", s.content, 403);
    await roles.SALES.post("site/seed", {}, 403);
    await roles.SALES.post("webproducts", { name: "X" }, 403);
    await roles.MANAGER.get("site");
  });
  test("content is validated", async () => {
    const s = await A.get("site");
    await A.put("site", { ...s.content, hero: { ...s.content.hero, title: "" } }, 422);
    await A.put("site", { ...s.content, brand: { ...s.content.brand, facebook: "javascript:alert(1)" } }, 422);
    await A.put("site", { ...s.content, brand: { ...s.content.brand, whatsapp: "abc" } }, 422);
    await A.put("site", { ...s.content, extra: 1 }, 422);
    await A.put("site", { ...s.content, brand: { ...s.content.brand, color: "red;}</style>" } }, 422);
  });
  test("publish with sample content and every page loads", async () => {
    const s = await A.get("site");
    await A.put("site", { ...s.content, published: true, brand: { ...s.content.brand, phone: "9876543210", email: "hello@a.test", whatsapp: "919876543210" } });
    const seeded = await A.post("site/seed", {});
    assert.ok(seeded.added.webproducts >= 8 && seeded.added.webguides >= 3 && seeded.added.webbrands >= 3);
    assert.deepEqual((await A.post("site/seed", {})).added, {}, "seeding twice adds nothing");
    for (const p of ["/site", "/site/about", "/site/products", "/site/solutions", "/site/resources", "/site/contact", "/site/request-quote", "/site/p/delivery-and-dispatch"]) {
      const r = await page(p);
      assert.equal(r.status, 200, p);
      assert.ok(r.text.includes("Renamed Ltd"), p);
    }
    const root = await page("/");
    assert.equal(root.status, 200); assert.ok(root.text.includes('href="/about"'), "front door shows the website with root links");
    assert.equal((await page("/about")).status, 200);
    assert.equal((await page("/products")).status, 200);
    assert.ok(!(await page("/customers")).text.includes("sx-header"), "app pages are not taken over");
    const signedIn = await page("/", { cookie: "csrf=x" });
    assert.ok(!signedIn.text.includes("sx-header"), "signed-in people still get the app at /");
    await A.put("site", { ...(await A.get("site")).content, brand: { ...s.content.brand, color: "#123456", color2: "#654321", phone: "9876543210", email: "hello@a.test", whatsapp: "919876543210" }, published: true });
    assert.ok((await page("/site")).text.includes("--c1:#123456"), "brand colour applied");
    const home = await page("/site");
    assert.ok(home.text.includes(s.content.hero.title.replace(/&/g, "&amp;")));
    assert.ok(home.text.includes("919876543210"), "whatsapp link");
    const products = await A.get("webproducts?limit=50");
    const first = products.items[0];
    assert.ok((await page(`/site/products/${first.slug}`)).text.includes(first.name));
    assert.equal((await page("/site/products/no-such-thing")).status, 404);
    assert.ok((await page("/sitemap.xml")).text.includes(`/products/${first.slug}`));
    assert.ok((await page("/robots.txt")).text.includes("sitemap"));
  });
  test("admin edits show on the site; hidden items disappear", async () => {
    const s = await A.get("site");
    await A.put("site", { ...s.content, hero: { ...s.content.hero, title: "Brand new heading 123" } });
    assert.ok((await page("/site")).text.includes("Brand new heading 123"));
    const p = (await A.get("webproducts?q=tile&limit=5")).items[0];
    await A.put(`webproducts/${p._id}`, { name: p.name, published: false, order: 1 });
    assert.ok(!(await page("/site/products")).text.includes(p.name));
    assert.equal((await page(`/site/products/${p.slug}`)).status, 404);
    assert.equal((await A.get(`webproducts?published=false`)).total, 1);
  });
  test("typed markup is shown as text, never run", async () => {
    const made = await A.post("webproducts", { name: "Probe <b>x</b>", description: "<script>window.hacked=1</script>\n\n## Title\n\n- one\n- two", published: true, order: 0 });
    const r = await page(`/site/products/${made.slug}`);
    assert.ok(!r.text.includes("<script>window.hacked"));
    assert.ok(r.text.includes("&lt;script&gt;window.hacked"));
    assert.ok(r.text.includes("<li>one</li>"));
    const dup = await A.post("webproducts", { name: "Probe <b>x</b>", published: true, order: 0 });
    assert.notEqual(dup.slug, made.slug);
    await A.del(`webproducts/${dup._id}`);
  });
  test("pictures: only PNG or JPEG, shown from the public address", async () => {
    await A.post("site/image/hero", { data: Buffer.from("not an image").toString("base64") }, 422);
    await A.post("site/image/other", { data: png }, 404);
    await A.post("site/image/hero", { data: png });
    const r = await call("public/image/hero");
    assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "image/png");
    assert.ok((await page("/site")).text.includes("/api/v1/public/image/hero"));
    const p = (await A.get("webproducts?limit=1")).items[0];
    await A.post(`webproducts/${p._id}/image`, { data: png });
    assert.equal((await call(`public/product-image/${p._id}`)).status, 200);
    await A.del("site/image/hero");
    assert.equal((await call("public/image/hero")).status, 404);
  });
  test("enquiry becomes an enquiry, a lead and a follow-up for today", async () => {
    const ip = { "x-real-ip": "10.1.1.1" };
    const send = (body, headers = ip) => call("public/enquiries", { method: "POST", body, headers });
    const dealsBefore = (await A.get("deals?limit=1")).total, fuBefore = (await A.get("followups?done=false&limit=1")).total;
    const ok = await send({ kind: "quote", name: "Ravi Sharma", company: "Sharma Builders", phone: "9812345678", city: "Jodhpur", message: "40 x 20 L waterproofing admixture", website: "" });
    assert.equal(ok.status, 201);
    const e = (await A.get("enquiries?q=Sharma")).items;
    assert.equal(e.length, 1); assert.equal(e[0].status, "new"); assert.equal(e[0].source, "website");
    assert.equal((await A.get("deals?limit=1")).total, dealsBefore + 1);
    const fus = await A.get("followups?done=false&limit=100");
    assert.equal(fus.total, fuBefore + 1);
    assert.ok(fus.items.some((f) => f.note.includes("Ravi Sharma") && f.dueDate === today));
    await roles.VIEWER.get("enquiries");
    await roles.VIEWER.put(`enquiries/${e[0]._id}`, { ...e[0], status: "closed" }, 403);
    await A.put(`enquiries/${e[0]._id}`, { kind: "quote", name: "Ravi Sharma", phone: "9812345678", email: "", status: "contacted" });
    assert.equal((await A.get("enquiries?status=contacted")).total, 1);
  });
  test("enquiry form refuses bad input, bots and floods", async () => {
    const ip = { "x-real-ip": "10.2.2.2" };
    const send = (body) => call("public/enquiries", { method: "POST", body, headers: ip });
    assert.equal((await send({ kind: "contact", name: "No contact", message: "hi" })).status, 422);
    assert.equal((await send({ kind: "quote", name: "A", phone: "9812345678", message: "x" })).status, 422);
    assert.equal((await send({ kind: "contact", name: "A", phone: "9812345678", message: "hi", admin: true })).status, 422);
    assert.equal((await send({ kind: "contact", name: "A", email: "bad", message: "hi" })).status, 422);
    const before = (await A.get("enquiries?limit=1")).total;
    assert.equal((await send({ kind: "contact", name: "Bot", phone: "9812345678", message: "buy now", website: "http://spam" })).status, 201);
    assert.equal((await A.get("enquiries?limit=1")).total, before, "bot message is dropped silently");
    let last;
    for (let i = 0; i < 6; i++) last = await send({ kind: "contact", name: `Flood ${i}`, phone: "9812345678", message: "hello" });
    assert.equal(last.status, 429);
  });
  test("another company's website and enquiries stay separate", async () => {
    const { id } = await dev.post("platform/tenants", { name: "Third Traders", stateCode: "08", gstin: "08AAAAA0000A1Z5", adminName: "C", adminEmail: "admin@c.test", adminPassword: PW });
    C = await login("admin@c.test"); await enable2fa(C);
    const cs = await C.get("site");
    assert.ok(cs.content.hero.text.includes("Third Traders"), "sample wording uses its own name");
    await C.put("site", { ...cs.content, published: true });
    const own = await C.post("webproducts", { name: "Only C product", published: true, order: 0 });
    assert.ok(!(await A.get("webproducts?q=Only")).items.length);
    await A.get(`webproducts/${own._id}`, 404);
    await A.put(`webproducts/${own._id}`, { name: "Hijack", published: true, order: 0 }, 404);
    await A.post(`webproducts/${own._id}/image`, { data: png }, 404);
    assert.equal((await C.get("enquiries")).total, 0);
    assert.ok(id);
  });
});
