import { MongoClient, Db } from "mongodb";

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) { super(message); }
}

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

const g = globalThis as unknown as { _mongo?: Promise<{ client: MongoClient; db: Db }> };

async function connect() {
  const client = new MongoClient(env("MONGODB_URI"));
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "chetak");
  const ix = (c: string, spec: Record<string, 1 | -1>, o: object = {}) => db.collection(c).createIndex(spec, o);
  await Promise.all([
    ix("users", { email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } }),
    ix("users", { username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } }),
    ix("users", { tenantId: 1 }),
    ix("sessions", { userId: 1 }),
    ix("sessions", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ix("limits", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ix("gstcache", { expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ix("audit", { tenantId: 1, at: -1 }),
    ix("documents", { tenantId: 1, type: 1, createdAt: -1 }),
    ix("documents", { tenantId: 1, type: 1, number: 1 }, { unique: true, partialFilterExpression: { number: { $type: "string" } } }),
    ix("documents", { tenantId: 1, type: 1, sourceId: 1 }, { unique: true, partialFilterExpression: { active: true, sourceId: { $type: "string" } } }),
    ix("balances", { tenantId: 1, itemId: 1, warehouseId: 1 }, { unique: true }),
    ix("items", { tenantId: 1, sku: 1 }, { unique: true }),
    ...["customers", "deals", "followups", "vendors", "warehouses", "stockmoves", "payments"].map((c) => ix(c, { tenantId: 1, createdAt: -1 })),
  ]);
  return { client, db };
}

export function mongo() {
  if (!g._mongo) g._mongo = connect().catch((e) => { g._mongo = undefined; throw e; });
  return g._mongo;
}
