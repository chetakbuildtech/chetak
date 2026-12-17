// Starts the built app against a throwaway database, runs the API tests, then drops it.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";

const uri = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true";
if (!/127\.0\.0\.1|localhost/.test(uri)) throw new Error("Tests only run against a local MongoDB");
const db = `chetak_test_${Date.now()}`;
const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB: db, JWT_SECRET: randomBytes(48).toString("base64"), ENCRYPTION_KEY: randomBytes(32).toString("base64"), BLOB_READ_WRITE_TOKEN: "", BLOB_STORE_ID: "", COOKIE_SECURE: "false", LOGIN_IP_LIMIT: "1000", BASE_URL: "http://127.0.0.1:3100", GST_API_URL: "http://127.0.0.1:3199/gst/{gstin}", GST_API_KEY: "test-key" };
const server = spawn("node_modules/.bin/next", ["start", "-p", "3100", "-H", "127.0.0.1"], { env, stdio: ["ignore", "ignore", "inherit"] });
let code = 1;
try {
  for (let i = 0; i < 60; i++) { if (await fetch(`${env.BASE_URL}/login`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
  code = await new Promise((r) => spawn("node", ["--test", "--test-concurrency=1", "tests/api.test.mjs"], { env, stdio: "inherit" }).on("exit", r));
  // The data left behind by all scenarios must still be consistent.
  code ||= await new Promise((r) => spawn("node", ["scripts/check-data.mjs"], { env, stdio: "inherit" }).on("exit", r));
} finally {
  server.kill();
  const c = new MongoClient(uri); await c.connect(); await c.db(db).dropDatabase(); await c.close();
}
process.exit(code);
