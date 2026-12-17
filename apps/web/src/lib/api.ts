import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { ClientSession, Document, Filter } from "mongodb";
import { z } from "zod";
import { mongo, HttpError, env } from "./core";
import { permissionsFor, Role } from "./perms";
import { SignJWT, jwtVerify } from "jose";
import { safeEqual } from "./security";

export type Doc = Document & { _id: string };
export interface User extends Doc { email?: string; username?: string; name: string; role: Role; tenantId: string | null; active: boolean; passwordHash: string; totpSecret?: string; totpEnabled?: boolean; totpLastStep?: number }
export interface Ctx {
  req: NextRequest; params: Record<string, string>; query: URLSearchParams;
  user: User; permissions: string[]; sessionId: string; tenantId: string; mfaPending: boolean; ip: string;
}
type Handler = (c: Ctx) => Promise<unknown>;
/** auth: "none" is public, "any" is any signed-in user (even before 2FA setup), otherwise a permission. */
interface Route { method: string; parts: string[]; auth: string; run: Handler }
const routes: Route[] = [];
export function route(method: string, path: string, auth: string, run: Handler) {
  routes.push({ method, parts: path.split("/").filter(Boolean), auth, run });
}

export const id = () => randomUUID();
export const jwtKey = () => new TextEncoder().encode(env("JWT_SECRET"));
export const signAccess = (userId: string, sessionId: string) =>
  new SignJWT({ sid: sessionId }).setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuedAt().setExpirationTime("10m").sign(jwtKey());

export async function body<T>(c: Ctx, schema: z.ZodType<T>): Promise<T> {
  if (!c.req.headers.get("content-type")?.includes("application/json")) throw new HttpError(415, "Send JSON");
  const text = await c.req.text();
  if (text.length > 200_000) throw new HttpError(413, "Request too large");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new HttpError(400, "Invalid JSON"); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(422, "Please check the highlighted fields", r.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })));
  return r.data;
}

/** Every query and write goes through here, so the tenant id cannot be left out or overridden. */
export async function scoped(c: { tenantId: string }, name: string, session?: ClientSession) {
  if (!c.tenantId) throw new HttpError(403, "No company selected");
  const col = (await mongo()).db.collection<Doc>(name);
  const t = c.tenantId;
  const f = (q: Filter<Doc> = {}) => ({ $and: [{ tenantId: t }, q] }) as Filter<Doc>;
  return {
    col, filter: f,
    find: (q?: Filter<Doc>) => col.find(f(q), { session }),
    get: (q: Filter<Doc>) => col.findOne(f(q), { session }),
    count: (q?: Filter<Doc>) => col.countDocuments(f(q), { session }),
    async must(docId: string, extra: Filter<Doc> = {}, what = "Record") {
      const d = await col.findOne(f({ _id: docId, ...extra } as Filter<Doc>), { session });
      if (!d) throw new HttpError(404, `${what} not found`);
      return d;
    },
    async insert(data: Record<string, unknown>) {
      const now = new Date();
      const d = { ...data, _id: (data._id as string) ?? id(), tenantId: t, createdAt: now, updatedAt: now } as Doc;
      await col.insertOne(d, { session });
      return d;
    },
    update: (q: Filter<Doc>, set: Record<string, unknown>, inc?: Record<string, number>) =>
      col.findOneAndUpdate(f(q), { $set: { ...set, updatedAt: new Date() }, ...(inc ? { $inc: inc } : {}) }, { session, returnDocument: "after" }),
    remove: (q: Filter<Doc>) => col.deleteOne(f(q), { session }),
  };
}

export async function audit(c: { tenantId?: string | null; user?: User; ip: string }, action: string, entity: string, entityId?: string, info?: unknown) {
  await (await mongo()).db.collection<Doc>("audit").insertOne({ _id: id(), tenantId: c.tenantId || null, userId: c.user?._id ?? null, userEmail: c.user?.email ?? c.user?.username ?? null, action, entity, entityId: entityId ?? null, info: info ?? null, ip: c.ip, at: new Date() });
}

export async function inTransaction<T>(fn: (s: ClientSession) => Promise<T>): Promise<T> {
  const s = (await mongo()).client.startSession();
  try { return await s.withTransaction(() => fn(s)); } finally { await s.endSession(); }
}

export async function rateLimit(key: string, max: number, seconds: number) {
  const col = (await mongo()).db.collection<Doc>("limits");
  const bucket = Math.floor(Date.now() / (seconds * 1000));
  const r = await col.findOneAndUpdate({ _id: `${key}:${bucket}` }, { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 1) * seconds * 1000) } }, { upsert: true, returnDocument: "after" });
  if ((r?.n ?? 0) > max) throw new HttpError(429, "Too many attempts. Try again later.");
}

export function pageArgs(q: URLSearchParams, sortable: string[]) {
  const page = Math.max(1, Math.trunc(Number(q.get("page")) || 1));
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(q.get("limit")) || 20)));
  const s = q.get("sort") ?? "-createdAt";
  const field = s.replace(/^-/, "");
  const sort: Record<string, 1 | -1> = sortable.includes(field) || field === "createdAt" ? { [field]: s.startsWith("-") ? -1 : 1 } : { createdAt: -1 };
  return { page, limit, skip: (page - 1) * limit, sort: { ...sort, _id: 1 as const } };
}
/** `from`/`to` query dates as a Mongo condition: text dates as they are, timestamps as India-time days. */
export function dateRange(q: URLSearchParams, field: string, timestamp = false) {
  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(k) ?? "") && !Number.isNaN(Date.parse(q.get(k)!)) ? q.get(k)! : null);
  const from = day("from"), to = day("to");
  if (!from && !to) return null;
  const at = (d: string, end: boolean) => (timestamp ? new Date(`${d}T${end ? "23:59:59.999" : "00:00:00"}+05:30`) : d);
  return { [field]: { ...(from ? { $gte: at(from, false) } : {}), ...(to ? { $lte: at(to, true) } : {}) } };
}
export const searchRegex = (s: string) => new RegExp(s.slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");

function match(method: string, path: string[]) {
  let pathExists = false;
  for (const r of routes) {
    if (r.parts.length !== path.length) continue;
    const params: Record<string, string> = {};
    if (!r.parts.every((p, i) => (p.startsWith(":") ? ((params[p.slice(1)] = path[i]), true) : p === path[i]))) continue;
    pathExists = true;
    if (r.method === method) return { r, params };
  }
  throw new HttpError(pathExists ? 405 : 404, pathExists ? "Method not allowed" : "Not found");
}

async function authenticate(req: NextRequest) {
  const bearer = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  const token = bearer ?? req.cookies.get("at")?.value;
  if (!token) throw new HttpError(401, "Please sign in");
  if (!bearer && req.method !== "GET") {
    const a = req.headers.get("x-csrf-token"), b = req.cookies.get("csrf")?.value;
    if (!a || !b || !safeEqual(a, b)) throw new HttpError(403, "Security check failed. Reload the page.");
  }
  let sub: string, sid: string;
  try {
    const { payload } = await jwtVerify(token, jwtKey(), { algorithms: ["HS256"] });
    sub = payload.sub!; sid = payload.sid as string;
  } catch { throw new HttpError(401, "Session expired"); }
  const { db } = await mongo();
  // Checked on every request, so sign-out, deactivation and suspension apply at once.
  const session = await db.collection<Doc>("sessions").findOne({ _id: sid, userId: sub, revoked: false });
  const user = session && (await db.collection<User>("users").findOne({ _id: sub, active: true }));
  if (!user) throw new HttpError(401, "Session ended");
  const tenant = user.tenantId ? await db.collection<Doc>("tenants").findOne({ _id: user.tenantId, status: "active" }) : null;
  if (user.tenantId && !tenant) throw new HttpError(403, "This company account is suspended");
  return { user, sessionId: sid, permissions: permissionsFor(user.role, tenant?.rolePermissions) };
}

export async function handle(req: NextRequest, path: string[]): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { r, params } = match(req.method, path);
    const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    const origin = req.headers.get("origin");
    if (req.method !== "GET" && origin && new URL(origin).host !== req.headers.get("host")) throw new HttpError(403, "Cross-site request refused");
    const c = { req, params, query: req.nextUrl.searchParams, ip } as Ctx;
    if (r.auth !== "none") {
      const a = await authenticate(req);
      c.user = a.user; c.permissions = a.permissions; c.sessionId = a.sessionId; c.tenantId = a.user.tenantId ?? "";
      c.mfaPending = ["DEVELOPER", "SUPER_ADMIN"].includes(a.user.role) && !a.user.totpEnabled;
      if (r.auth !== "any") {
        if (c.mfaPending) throw new HttpError(403, "Set up two-factor sign-in first");
        if (!a.permissions.includes(r.auth)) throw new HttpError(403, "You do not have permission for this");
      }
    }
    const out = await r.run(c);
    if (out instanceof Response) return out;
    return NextResponse.json(out ?? { ok: true }, { status: req.method === "POST" ? 201 : 200, headers });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message, details: e.details }, { status: e.status, headers });
    if ((e as { code?: number }).code === 11000) return NextResponse.json({ error: "That value is already in use" }, { status: 409, headers });
    console.error("API error", req.method, path.join("/"), (e as Error).message);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500, headers });
  }
}
