import { mongo } from "./core";
import { hashPassword } from "./security";
import { inTransaction, id, Doc } from "./api";

/**
 * Creates the first company and super admin from the FIRST_ADMIN_* settings.
 * Does nothing once any user exists, so the settings can be removed after the first sign-in.
 */
export async function ensureFirstAdmin() {
  const username = process.env.FIRST_ADMIN_USERNAME?.trim().toLowerCase();
  const password = process.env.FIRST_ADMIN_PASSWORD;
  if (!username || !password) return;
  const { db } = await mongo();
  if (await db.collection("users").findOne({}, { projection: { _id: 1 } })) return;
  if (!/^[a-z0-9._-]{3,40}$/.test(username) || password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    console.error("First admin not created: the username needs 3-40 letters or numbers, the password 10+ characters with a letter and a number.");
    return;
  }
  const email = process.env.FIRST_ADMIN_EMAIL?.trim().toLowerCase();
  const tenantId = "first-company", now = new Date(); // fixed id: two sign-ins at once cannot create two companies
  const passwordHash = await hashPassword(password);
  await inTransaction(async (session) => {
    await db.collection<Doc>("tenants").insertOne({ _id: tenantId, name: process.env.FIRST_ADMIN_COMPANY || "Chetak Buildtech", stateCode: process.env.FIRST_ADMIN_STATE_CODE || "08", gstin: "", address: "", phone: "", email: "", terms: "Payment due within 30 days.", status: "active", createdAt: now }, { session });
    await db.collection<Doc>("users").insertOne({ _id: id(), tenantId, username, ...(email ? { email } : {}), name: username, role: "SUPER_ADMIN", active: true, passwordHash, createdAt: now }, { session });
  }).catch(async (e) => { if (!(await db.collection("users").findOne({ username }))) throw e; });
}
