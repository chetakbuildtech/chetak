import { z } from "zod";
import { route, body, audit, scoped, pageArgs, searchRegex, inTransaction, id, Doc, User, Ctx } from "./api";
import { mongo, HttpError } from "./core";
import { hashPassword } from "./security";
import { ROLES, EDITABLE_ROLES, GRANTABLE, normalize, permissionsFor } from "./perms";
import { password } from "./routes-auth";
import { text, opt, email, phone, gstin, stateCode, percent } from "./fields";
import { saveFile, readFile } from "./storage";

const db = async () => (await mongo()).db;
const users = async () => (await db()).collection<User>("users");
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/, "3 to 40 letters, numbers, dots, dashes").or(z.literal("")).optional();
const emailReq = z.string().trim().toLowerCase().pipe(z.email("Not a valid email"));
const safe = (u: Doc) => ({ id: u._id, email: u.email, username: u.username, name: u.name, role: u.role, active: u.active, totpEnabled: !!u.totpEnabled, createdAt: u.createdAt });

const company = {
  name: text(), address: opt(400), gstin, stateCode, phone, email,
  terms: opt(3000),
  // printed on documents
  tagline: opt(80), city: opt(60), msme: opt(40), contactName: opt(80), signatory: opt(80), closing: opt(500),
  bankName: opt(80), bankAccountName: opt(100),
  bankAccountNumber: z.string().trim().regex(/^$|^[0-9]{6,20}$/, "6 to 20 digits").default(""),
  bankIfsc: z.string().trim().toUpperCase().regex(/^$|^[A-Z]{4}0[A-Z0-9]{6}$/, "Not a valid IFSC code").default(""),
};

// ---- developer (platform) ----
route("GET", "platform/tenants", "platform:manage", async () => {
  const d = await db();
  const list = await d.collection<Doc>("tenants").find().sort({ createdAt: -1 }).toArray();
  return { items: await Promise.all(list.map(async (t) => ({ ...t, id: t._id, users: await d.collection("users").countDocuments({ tenantId: t._id }) }))), total: list.length };
});

route("POST", "platform/tenants", "platform:manage", async (c) => {
  const b = await body(c, z.strictObject({ name: text(), stateCode, gstin, address: opt(300), adminName: text(), adminEmail: emailReq, adminPassword: password }));
  const tenantId = id(), adminId = id(), now = new Date();
  const passwordHash = await hashPassword(b.adminPassword);
  const d = await db();
  await inTransaction(async (session) => {
    await d.collection<Doc>("tenants").insertOne({ _id: tenantId, name: b.name, stateCode: b.stateCode, gstin: b.gstin, address: b.address, phone: "", email: "", terms: "Payment due within 30 days.", status: "active", createdAt: now }, { session });
    await d.collection<Doc>("users").insertOne({ _id: adminId, tenantId, email: b.adminEmail, name: b.adminName, role: "SUPER_ADMIN", active: true, passwordHash, createdAt: now }, { session });
  });
  await audit({ ...c, tenantId }, "tenant.created", "tenant", tenantId);
  return { id: tenantId };
});

route("PATCH", "platform/tenants/:id", "platform:manage", async (c) => {
  const b = await body(c, z.strictObject({ status: z.enum(["active", "suspended"]).optional(), name: text().optional() }));
  const r = await (await db()).collection<Doc>("tenants").findOneAndUpdate({ _id: c.params.id }, { $set: b }, { returnDocument: "after" });
  if (!r) throw new HttpError(404, "Company not found");
  await audit({ ...c, tenantId: c.params.id }, "tenant.updated", "tenant", c.params.id, b);
  return r;
});

// ---- company profile ----
route("GET", "company", "dashboard:read", async (c) => {
  const t = await (await db()).collection<Doc>("tenants").findOne({ _id: c.tenantId });
  return { ...t, id: t!._id, taxRates: t!.taxRates ?? [0, 5, 18, 40], hasLogo: !!t!.logo, hasFooter: !!t!.footer };
});
route("PATCH", "company", "company:write", async (c) => {
  const b = await body(c, z.strictObject({ ...company, taxRates: z.array(percent).min(1).max(12) }));
  await (await db()).collection<Doc>("tenants").updateOne({ _id: c.tenantId }, { $set: b });
  await audit(c, "company.updated", "tenant", c.tenantId);
  return { ok: true };
});
// the letterhead logo, and the strip printed at the foot of every document
for (const kind of ["logo", "footer"] as const) {
  route("POST", `company/${kind}`, "company:write", async (c) => {
    const b = await body(c, z.strictObject({ data: z.string().max(180_000, "Image must be under 130 KB") }));
    const buf = Buffer.from(b.data, "base64");
    const png = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    if (!png && !jpg) throw new HttpError(422, "Image must be a PNG or JPEG");
    const path = `tenants/${c.tenantId}/${kind}`;
    await saveFile(path, buf, png ? "image/png" : "image/jpeg");
    await (await db()).collection<Doc>("tenants").updateOne({ _id: c.tenantId }, { $set: { [kind]: { path, type: png ? "image/png" : "image/jpeg" } } });
    await audit(c, `company.${kind}`, "tenant", c.tenantId);
    return { ok: true };
  });
  route("GET", `company/${kind}`, "dashboard:read", async (c) => {
    const t = await (await db()).collection<Doc>("tenants").findOne({ _id: c.tenantId });
    const file = t?.[kind] && (await readFile(t[kind].path));
    if (!file) throw new HttpError(404, "No image");
    return new Response(new Uint8Array(file), { headers: { "Content-Type": t![kind].type, "Cache-Control": "private, max-age=60" } });
  });
}

// ---- users and roles ----
route("GET", "roles", "users:read", async (c) => {
  const t = await (await db()).collection<Doc>("tenants").findOne({ _id: c.tenantId });
  return {
    grantable: GRANTABLE,
    roles: ROLES.map((role) => ({ role, permissions: permissionsFor(role, t?.rolePermissions), editable: role !== "SUPER_ADMIN", customised: !!t?.rolePermissions?.[role] })),
  };
});

const editableRole = (name: string) => {
  const role = EDITABLE_ROLES.find((r) => r === name);
  if (!role) throw new HttpError(409, "That role cannot be changed");
  return role;
};

route("PUT", "roles/:role", "users:write", async (c) => {
  const role = editableRole(c.params.role);
  const b = await body(c, z.strictObject({ permissions: z.array(z.enum(GRANTABLE as [string, ...string[]])).max(30) }));
  const permissions = normalize(b.permissions);
  await (await db()).collection<Doc>("tenants").updateOne({ _id: c.tenantId }, { $set: { [`rolePermissions.${role}`]: permissions } });
  await audit(c, "role.updated", "role", role, { permissions });
  return { role, permissions };
});

route("DELETE", "roles/:role", "users:write", async (c) => {
  const role = editableRole(c.params.role);
  await (await db()).collection<Doc>("tenants").updateOne({ _id: c.tenantId }, { $unset: { [`rolePermissions.${role}`]: "" } });
  await audit(c, "role.reset", "role", role);
  return { ok: true };
});

route("GET", "users", "users:read", async (c) => {
  const s = await scoped(c, "users");
  const p = pageArgs(c.query, ["name", "email", "role"]);
  const q = c.query.get("q");
  const filter = q ? { $or: [{ name: searchRegex(q) }, { email: searchRegex(q) }] } : {};
  return { items: (await s.find(filter).sort(p.sort).skip(p.skip).limit(p.limit).toArray()).map(safe), total: await s.count(filter), page: p.page, limit: p.limit };
});

route("POST", "users", "users:write", async (c) => {
  const b = await body(c, z.strictObject({ name: text(), email: emailReq, username, role: z.enum(ROLES), password }));
  const s = await scoped(c, "users");
  const u = await s.insert({ name: b.name, email: b.email, ...(b.username ? { username: b.username } : {}), role: b.role, active: true, passwordHash: await hashPassword(b.password) });
  await audit(c, "user.created", "user", u._id, { role: b.role });
  return safe(u);
});

async function keepAnAdmin(c: Ctx, target: Doc) {
  if (target.role !== "SUPER_ADMIN" || !target.active) return;
  if ((await (await scoped(c, "users")).count({ role: "SUPER_ADMIN", active: true })) <= 1) throw new HttpError(409, "A company needs at least one active super admin");
}

route("PATCH", "users/:id", "users:write", async (c) => {
  const b = await body(c, z.strictObject({ name: text().optional(), role: z.enum(ROLES).optional(), active: z.boolean().optional(), password: password.optional(), resetTwoFactor: z.boolean().optional() }));
  const s = await scoped(c, "users");
  const u = await s.must(c.params.id, {}, "User");
  const demoting = (b.role && b.role !== "SUPER_ADMIN") || b.active === false;
  if (demoting && u._id === c.user._id) throw new HttpError(409, "You cannot remove your own access");
  if (demoting) await keepAnAdmin(c, u);
  const { password: pw, resetTwoFactor, ...set } = b;
  const out = await s.update({ _id: u._id }, { ...set, ...(pw ? { passwordHash: await hashPassword(pw) } : {}), ...(resetTwoFactor ? { totpEnabled: false, totpSecret: null } : {}) });
  if (pw || b.active === false || resetTwoFactor || (b.role && b.role !== u.role)) await (await users()).db.collection<Doc>("sessions").updateMany({ userId: u._id }, { $set: { revoked: true } });
  await audit(c, "user.updated", "user", u._id, { ...set, passwordReset: !!pw, resetTwoFactor });
  return safe(out!);
});

route("DELETE", "users/:id", "users:write", async (c) => {
  const s = await scoped(c, "users");
  const u = await s.must(c.params.id, {}, "User");
  if (u._id === c.user._id) throw new HttpError(409, "You cannot delete yourself");
  await keepAnAdmin(c, u);
  for (const col of ["deals", "followups"])
    if (await (await scoped(c, col)).get({ ownerId: u._id })) throw new HttpError(409, "This user owns deals or follow-ups. Reassign them, or deactivate the user instead.");
  await s.remove({ _id: u._id });
  await (await db()).collection<Doc>("sessions").updateMany({ userId: u._id }, { $set: { revoked: true } });
  await audit(c, "user.deleted", "user", u._id, { email: u.email });
  return { ok: true };
});

route("GET", "audit", "audit:read", async (c) => {
  const s = await scoped(c, "audit");
  const p = pageArgs(c.query, []);
  return { items: await s.find().sort({ at: -1 }).skip(p.skip).limit(p.limit).toArray(), total: await s.count(), page: p.page, limit: p.limit };
});
