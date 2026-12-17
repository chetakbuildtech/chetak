// Creates the first developer account. Usage:
// MONGODB_URI=... DEVELOPER_EMAIL=... DEVELOPER_PASSWORD=... node scripts/create-developer.mjs
import { MongoClient } from "mongodb";
import { hash } from "@node-rs/argon2";
import { randomUUID } from "node:crypto";

const { MONGODB_URI, MONGODB_DB = "chetak", DEVELOPER_EMAIL, DEVELOPER_PASSWORD } = process.env;
if (!MONGODB_URI || !DEVELOPER_EMAIL || !DEVELOPER_PASSWORD) throw new Error("Set MONGODB_URI, DEVELOPER_EMAIL and DEVELOPER_PASSWORD");
if (DEVELOPER_PASSWORD.length < 12) throw new Error("Use at least 12 characters");
const client = new MongoClient(MONGODB_URI);
await client.connect();
const users = client.db(MONGODB_DB).collection("users");
await users.createIndex({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });
const email = DEVELOPER_EMAIL.trim().toLowerCase();
if (await users.findOne({ email })) console.log("That account already exists. Nothing changed.");
else {
  await users.insertOne({ _id: randomUUID(), tenantId: null, email, name: "Developer", role: "DEVELOPER", active: true, passwordHash: await hash(DEVELOPER_PASSWORD, { memoryCost: 19456, timeCost: 2, parallelism: 1 }), createdAt: new Date() });
  console.log("Developer account created. Sign in and set up two-factor.");
}
await client.close();
