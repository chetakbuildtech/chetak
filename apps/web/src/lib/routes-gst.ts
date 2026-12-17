import { route, rateLimit, audit, Doc } from "./api";
import { mongo, HttpError } from "./core";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function checkDigit(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CHARS.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36];
}

/** GSP and reseller APIs mostly pass through the GSTN fields, wrapped differently. Find the object that holds them. */
function findRecord(v: unknown, depth = 0): Record<string, any> | null {
  if (!v || typeof v !== "object" || depth > 5) return null;
  if ("lgnm" in v) return v as Record<string, any>;
  for (const x of Object.values(v)) { const r = findRecord(x, depth + 1); if (r) return r; }
  return null;
}

async function fromProvider(gstin: string) {
  const template = process.env.GST_API_URL;
  if (!template) return { available: false, message: "Business details need a GST provider key. State code and PAN were filled." };
  const col = (await mongo()).db.collection<Doc>("gstcache");
  const hit = await col.findOne({ _id: gstin, expiresAt: { $gt: new Date() } });
  if (hit) return { available: true, details: hit.details };
  const url = new URL(template.replace("{gstin}", gstin));
  if (url.protocol !== "https:" && url.hostname !== "127.0.0.1") throw new HttpError(500, "The GST provider address must use https");
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.GST_API_KEY) headers[process.env.GST_API_KEY_HEADER || "x-api-key"] = process.env.GST_API_KEY;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000), redirect: "error" }).catch(() => null);
  if (!res?.ok) throw new HttpError(502, res?.status === 404 ? "This GSTIN was not found" : "The GST service did not respond. Enter the details by hand.");
  const r = findRecord(await res.json().catch(() => null));
  if (!r) throw new HttpError(502, "The GST service returned no business details");
  const a = r.pradr?.addr ?? {};
  const s = (x: unknown, max: number) => String(x ?? "").trim().slice(0, max);
  const d = s(r.rgdt, 10).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const details = {
    legalName: s(r.lgnm, 120), tradeName: s(r.tradeNam, 120), status: s(r.sts, 30), constitution: s(r.ctb, 80),
    registeredOn: d ? `${d[3]}-${d[2]}-${d[1]}` : "",
    address: s([a.flno, a.bno, a.bnm, a.st, a.loc, a.dst, a.stcd, a.pncd].filter(Boolean).join(", "), 300),
    city: s(a.dst || a.city || a.loc, 120),
  };
  await col.replaceOne({ _id: gstin }, { details, expiresAt: new Date(Date.now() + 864e5) }, { upsert: true });
  return { available: true, details };
}

route("GET", "gst/:gstin", "any", async (c) => {
  if (c.mfaPending) throw new HttpError(403, "Set up two-factor sign-in first");
  // Provider calls cost money, so only people who can add a business may make them.
  if (!c.permissions.some((p) => ["crm:write", "purchase:write", "company:write", "platform:manage"].includes(p))) throw new HttpError(403, "You do not have permission for this");
  const gstin = c.params.gstin.toUpperCase();
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/.test(gstin) || checkDigit(gstin.slice(0, 14)) !== gstin[14]) throw new HttpError(422, "This GSTIN is not valid. Check it for a typing mistake.");
  await rateLimit(`gst:${c.tenantId || c.user._id}`, 30, 600);
  const out = await fromProvider(gstin);
  await audit(c, "gst.lookup", "gstin", gstin);
  return { gstin, stateCode: gstin.slice(0, 2), pan: gstin.slice(2, 12), ...out };
});
