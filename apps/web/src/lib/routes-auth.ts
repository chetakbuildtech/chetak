import { NextResponse } from "next/server";
import { z } from "zod";
import QRCode from "qrcode";
import { route, body, audit, rateLimit, signAccess, id, User, Doc, Ctx } from "./api";
import { mongo, HttpError } from "./core";
import { ensureFirstAdmin } from "./bootstrap";
import { checkPassword, hashPassword, newToken, sha256, encrypt, decrypt, newTotpSecret, totpStep } from "./security";

const DAYS = 30 * 864e5; // a sign-in lasts 30 days, then the person signs in again
export const password = z.string().min(10, "At least 10 characters").max(128).regex(/[A-Za-z]/, "Add a letter").regex(/\d/, "Add a number");
const DUMMY = hashPassword("not-a-real-password-1");

const db = async () => (await mongo()).db;
const publicUser = (u: User) => ({ id: u._id, email: u.email, username: u.username, name: u.name, role: u.role, totpEnabled: !!u.totpEnabled });

/** Browsers get httpOnly cookies and never see the tokens. Native apps send `x-client: android` and get them in the body. */
async function issue(userId: string, sessionId: string, refresh: string, native: boolean, extra: object) {
  const access = await signAccess(userId, sessionId);
  const res = NextResponse.json(native ? { ...extra, accessToken: access, refreshToken: refresh } : extra, { status: 200, headers: { "Cache-Control": "no-store" } });
  if (!native) {
    const o = { sameSite: "strict" as const, secure: process.env.COOKIE_SECURE !== "false", path: "/" };
    res.cookies.set("at", access, { ...o, httpOnly: true, maxAge: 600 });
    res.cookies.set("rt", refresh, { ...o, httpOnly: true, maxAge: DAYS / 1000, path: "/api/v1/auth" });
    res.cookies.set("csrf", newToken(), { ...o, maxAge: DAYS / 1000 });
  }
  return res;
}

export async function checkTotp(user: User, code: string) {
  const step = user.totpSecret ? totpStep(decrypt(user.totpSecret), code) : null;
  if (step === null || step <= (user.totpLastStep ?? 0)) return false;
  const r = await (await db()).collection<User>("users").updateOne({ _id: user._id, $or: [{ totpLastStep: { $lt: step } }, { totpLastStep: { $exists: false } }] }, { $set: { totpLastStep: step } });
  return r.modifiedCount === 1;
}

route("POST", "auth/login", "none", async (c) => {
  const b = await body(c, z.strictObject({ email: z.string().trim().toLowerCase().min(3).max(120), password: z.string().min(1).max(128), code: z.string().regex(/^\d{6}$/).optional() }));
  await rateLimit(`login:${c.ip}`, Number(process.env.LOGIN_IP_LIMIT || 30), 900);
  await rateLimit(`login:${b.email}`, 8, 900);
  await ensureFirstAdmin();
  const user = await (await db()).collection<User>("users").findOne({ $or: [{ email: b.email }, { username: b.email }] });
  const ok = await checkPassword(user?.passwordHash ?? (await DUMMY), b.password);
  if (!user || !ok || !user.active) {
    await audit({ ip: c.ip, tenantId: user?.tenantId }, "login.failed", "user", user?._id);
    throw new HttpError(401, "Sign-in name or password is not correct");
  }
  if (user.tenantId && !(await (await db()).collection<Doc>("tenants").findOne({ _id: user.tenantId, status: "active" }))) throw new HttpError(403, "This company account is suspended");
  if (user.totpEnabled) {
    if (!b.code) throw new HttpError(401, "Enter the 6 digit code", { totpRequired: true });
    if (!(await checkTotp(user, b.code))) throw new HttpError(401, "That code is not correct or was already used", { totpRequired: true });
  }
  const sid = id(), refresh = newToken();
  await (await db()).collection<Doc>("sessions").insertOne({ _id: sid, userId: user._id, hash: sha256(refresh), previous: [], revoked: false, expiresAt: new Date(Date.now() + DAYS) });
  await audit({ ip: c.ip, tenantId: user.tenantId, user }, "login", "user", user._id);
  return issue(user._id, sid, refresh, c.req.headers.get("x-client") === "android", { user: publicUser(user) });
});

async function refreshToken(c: Ctx) {
  const cookie = c.req.cookies.get("rt")?.value;
  if (cookie) return { token: cookie, native: false };
  const b = await body(c, z.strictObject({ refreshToken: z.string().max(100) }));
  return { token: b.refreshToken, native: true };
}

route("POST", "auth/refresh", "none", async (c) => {
  const { token, native } = await refreshToken(c);
  const sessions = (await db()).collection<Doc>("sessions");
  const next = newToken(), h = sha256(token);
  const s = await sessions.findOneAndUpdate({ hash: h, revoked: false, expiresAt: { $gt: new Date() } }, { $set: { hash: sha256(next) }, $push: { previous: { $each: [h], $slice: -20 } } as never }, { returnDocument: "after" });
  if (!s) {
    // An old token used again means it was copied: end that sign-in.
    await sessions.updateMany({ previous: h }, { $set: { revoked: true } });
    throw new HttpError(401, "Session ended. Please sign in again.");
  }
  const user = await (await db()).collection<User>("users").findOne({ _id: s.userId, active: true });
  if (!user) throw new HttpError(401, "Session ended");
  return issue(user._id, s._id, next, native, { user: publicUser(user) });
});

route("POST", "auth/logout", "any", async (c) => {
  await (await db()).collection<Doc>("sessions").updateOne({ _id: c.sessionId }, { $set: { revoked: true } });
  await audit(c, "logout", "user", c.user._id);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete("at"); res.cookies.delete("csrf");
  res.cookies.set("rt", "", { path: "/api/v1/auth", maxAge: 0 });
  return res;
});

route("GET", "auth/me", "any", async (c) => {
  const t = c.tenantId ? await (await db()).collection<Doc>("tenants").findOne({ _id: c.tenantId }) : null;
  return { user: publicUser(c.user), permissions: c.permissions, mfaPending: c.mfaPending, company: t && { id: t._id, name: t.name, stateCode: t.stateCode } };
});

route("POST", "auth/2fa/setup", "any", async (c) => {
  if (c.user.totpEnabled) throw new HttpError(409, "Two-factor sign-in is already on");
  const secret = newTotpSecret();
  await (await db()).collection<User>("users").updateOne({ _id: c.user._id }, { $set: { totpSecret: encrypt(secret) } });
  const uri = `otpauth://totp/Chetak:${encodeURIComponent(c.user.email ?? c.user.username!)}?secret=${secret}&issuer=Chetak`;
  return { secret, uri, qr: await QRCode.toDataURL(uri, { margin: 1, width: 200 }) };
});

route("POST", "auth/2fa/verify", "any", async (c) => {
  const { code } = await body(c, z.strictObject({ code: z.string().regex(/^\d{6}$/, "6 digits") }));
  await rateLimit(`totp:${c.user._id}`, 8, 900);
  if (!(await checkTotp(c.user, code))) throw new HttpError(422, "That code is not correct");
  await (await db()).collection<User>("users").updateOne({ _id: c.user._id }, { $set: { totpEnabled: true } });
  await audit(c, "2fa.enabled", "user", c.user._id);
  return { ok: true };
});

route("POST", "auth/password", "any", async (c) => {
  const b = await body(c, z.strictObject({ current: z.string().max(128), next: password }));
  await rateLimit(`password:${c.user._id}`, 5, 900);
  if (!(await checkPassword(c.user.passwordHash, b.current))) throw new HttpError(422, "Current password is not correct");
  await (await db()).collection<User>("users").updateOne({ _id: c.user._id }, { $set: { passwordHash: await hashPassword(b.next) } });
  await (await db()).collection<Doc>("sessions").updateMany({ userId: c.user._id, _id: { $ne: c.sessionId } }, { $set: { revoked: true } });
  await audit(c, "password.changed", "user", c.user._id);
  return { ok: true };
});
