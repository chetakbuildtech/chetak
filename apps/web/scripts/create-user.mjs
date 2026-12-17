// Creates a company (if needed) and its super admin login. Asks for everything; the password is not shown or stored in files.
//   node --env-file=.env.local scripts/create-user.mjs
import { MongoClient } from "mongodb";
import { hash } from "@node-rs/argon2";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

const { MONGODB_URI, MONGODB_DB = "chetak" } = process.env;
if (!MONGODB_URI) throw new Error("Set MONGODB_URI in .env.local");

let hidden = false;
const out = new Writable({ write(chunk, _e, done) { if (!hidden) process.stdout.write(chunk); done(); } });
const rl = createInterface({ input: process.stdin, output: out, terminal: Boolean(process.stdin.isTTY) });
const lines = rl[Symbol.asyncIterator]();
async function ask(question, { fallback = "", secret = false } = {}) {
  process.stdout.write(`${question}${fallback ? ` [${fallback}]` : ""}: `);
  hidden = secret;
  const { value = "" } = await lines.next();
  if (hidden) process.stdout.write("\n");
  hidden = false;
  return (secret ? value : value.trim()) || fallback;
}

const company = await ask("Company name", { fallback: "Chetak Buildtech" });
const stateCode = await ask("GST state code", { fallback: "08" });
const username = (await ask("Username", { fallback: "chetakBuildtech" })).toLowerCase();
const email = (await ask("Email (optional, can also be used to sign in)")).toLowerCase();
const password = await ask("Password (hidden)", { secret: true });
const again = await ask("Password again", { secret: true });
rl.close();

if (!/^\d{2}$/.test(stateCode)) throw new Error("State code is 2 digits");
if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new Error("Username: 3 to 40 letters, numbers, dots or dashes");
if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That email is not valid");
if (password !== again) throw new Error("The passwords do not match");
if (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) throw new Error("Password needs 10 or more characters with a letter and a number");

const client = new MongoClient(MONGODB_URI);
await client.connect();
const db = client.db(MONGODB_DB);
const users = db.collection("users");
await users.createIndex({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } });
await users.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
if (await users.findOne({ $or: [{ username }, ...(email ? [{ email }] : [])] })) console.log("That username or email already exists. Nothing changed.");
else {
  let tenant = await db.collection("tenants").findOne({ name: company });
  if (!tenant) {
    tenant = { _id: randomUUID(), name: company, stateCode, gstin: "", address: "", phone: "", email: "", terms: "Payment due within 30 days.", status: "active", createdAt: new Date() };
    await db.collection("tenants").insertOne(tenant);
  }
  await users.insertOne({ _id: randomUUID(), tenantId: tenant._id, username, ...(email ? { email } : {}), name: username, role: "SUPER_ADMIN", active: true, passwordHash: await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }), createdAt: new Date() });
  console.log(`Created super admin "${username}"${email ? ` (${email})` : ""} for ${tenant.name}. On first sign-in, set up two-factor.`);
}
await client.close();
