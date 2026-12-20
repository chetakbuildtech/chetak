import { z } from "zod";
import { route, body, audit, scoped, rateLimit, Doc, Ctx } from "./api";
import { HttpError, mongo } from "./core";
import { text, opt, email, phone } from "./fields";
import { registerResources, Resource } from "./routes-crm";
import { saveFile, readFile } from "./storage";
import { SAMPLE_BRANDS, SAMPLE_GUIDES, SAMPLE_PAGES, SAMPLE_PRODUCTS, sampleContent, siteTenant, slugify } from "./site";

const db = async () => (await mongo()).db;
const url = z.union([z.literal(""), z.url("Use a full web address starting with https://").refine((u) => /^https?:\/\//.test(u), "Use http or https")]).default("");
const hex = z.string().trim().regex(/^(#[0-9a-fA-F]{6})?$/, "Use a colour like #D4AF37").default("");
const pair = z.strictObject({ title: text(80), text: opt(400) });
const contentSchema = z.strictObject({
  published: z.boolean(),
  brand: z.strictObject({ color: hex, color2: hex, dark: hex, tagline: opt(100), since: opt(4), phone, phone2: phone, email, whatsapp: z.string().trim().regex(/^$|^[0-9]{10,14}$/, "Digits only, with country code, for example 919876543210").default(""), address: opt(300), hours: opt(100), facebook: url, instagram: url, linkedin: url, youtube: url }),
  hero: z.strictObject({ eyebrow: opt(80), title: text(120), text: opt(400), primaryLabel: opt(30), secondaryLabel: opt(30) }),
  stats: z.array(z.strictObject({ value: text(20), label: text(60) })).max(8),
  solutions: z.array(pair).max(8), why: z.array(pair).max(8), sectors: z.array(pair).max(12),
  clients: z.array(text(80)).max(30),
  about: z.strictObject({ title: text(100), intro: opt(500), body: opt(4000), mission: opt(300), vision: opt(300), values: z.array(pair).max(6) }),
  cta: z.strictObject({ title: opt(100), text: opt(300) }),
  seo: z.strictObject({ title: opt(70), description: opt(170) }),
});

const tenantOf = async (c: Ctx) => (await db()).collection<Doc>("tenants").findOne({ _id: c.tenantId });

route("GET", "site", "site:write", async (c) => {
  const t = (await tenantOf(c))!;
  const saved = await (await db()).collection<Doc>("sites").findOne({ _id: c.tenantId });
  return { saved: !!saved, content: { ...sampleContent(t as never), ...(saved?.content ?? {}) }, images: { hero: !!saved?.images?.hero, about: !!saved?.images?.about }, counts: await counts(c) };
});
route("GET", "site/sample", "site:write", async (c) => ({ content: sampleContent((await tenantOf(c)) as never) }));
route("PUT", "site", "site:write", async (c) => {
  const content = await body(c, contentSchema);
  await (await db()).collection<Doc>("sites").updateOne({ _id: c.tenantId }, { $set: { content, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  await audit(c, "site.updated", "site", c.tenantId, { published: content.published });
  return { ok: true };
});

async function counts(c: Ctx) {
  const out: Record<string, number> = {};
  for (const n of ["webproducts", "webbrands", "webguides", "webpages"]) out[n] = await (await scoped(c, n)).count();
  return out;
}

// sample products, brands, guides and a page, added only to empty lists
route("POST", "site/seed", "site:write", async (c) => {
  const added: Record<string, number> = {};
  const fill = async (name: string, rows: Record<string, unknown>[], key: string) => {
    const s = await scoped(c, name);
    if (await s.count()) return;
    for (const [i, r] of rows.entries()) await s.insert({ ...r, slug: slugify(String(r[key])), published: true, order: i + 1 });
    added[name] = rows.length;
  };
  await fill("webbrands", SAMPLE_BRANDS.map((b) => ({ ...b, website: "" })), "name");
  await fill("webproducts", SAMPLE_PRODUCTS.map((p) => ({ ...p, brand: "", featured: false })), "name");
  await fill("webguides", SAMPLE_GUIDES, "title");
  await fill("webpages", SAMPLE_PAGES, "title");
  await audit(c, "site.seeded", "site", c.tenantId, added);
  return { added };
});

// ---- pictures: hero and about on the page, one per product ----
const image = async (c: Ctx) => {
  const b = await body(c, z.strictObject({ data: z.string().max(180_000, "Image must be under 130 KB") }));
  const buf = Buffer.from(b.data, "base64");
  const png = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  if (!png && !jpg) throw new HttpError(422, "Image must be a PNG or JPEG");
  return { buf, type: png ? "image/png" : "image/jpeg" };
};
const send = (file: Buffer, type: string, shared = false) => new Response(new Uint8Array(file), { headers: { "Content-Type": type, "Cache-Control": shared ? "public, max-age=300" : "private, no-cache", "X-Content-Type-Options": "nosniff" } });

route("POST", "site/image/:key", "site:write", async (c) => {
  if (!["hero", "about"].includes(c.params.key)) throw new HttpError(404, "Not found");
  const { buf, type } = await image(c);
  const path = `tenants/${c.tenantId}/site/${c.params.key}`;
  await saveFile(path, buf, type);
  await (await db()).collection<Doc>("sites").updateOne({ _id: c.tenantId }, { $set: { [`images.${c.params.key}`]: { path, type }, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  await audit(c, "site.image", "site", c.tenantId, { key: c.params.key });
  return { ok: true };
});
route("GET", "site/image/:key", "site:write", async (c) => {
  const e = (await (await db()).collection<Doc>("sites").findOne({ _id: c.tenantId }))?.images?.[c.params.key];
  const f = e && ["hero", "about"].includes(c.params.key) ? await readFile(e.path) : null;
  if (!f) throw new HttpError(404, "No image");
  return send(f, e.type);
});
route("DELETE", "site/image/:key", "site:write", async (c) => {
  if (!["hero", "about"].includes(c.params.key)) throw new HttpError(404, "Not found");
  await (await db()).collection<Doc>("sites").updateOne({ _id: c.tenantId }, { $unset: { [`images.${c.params.key}`]: "" }, $set: { updatedAt: new Date() } });
  return { ok: true };
});
route("POST", "webproducts/:id/image", "site:write", async (c) => {
  const s = await scoped(c, "webproducts");
  await s.must(c.params.id, {}, "Product");
  const { buf, type } = await image(c);
  const path = `tenants/${c.tenantId}/products/${c.params.id}`;
  await saveFile(path, buf, type);
  await s.update({ _id: c.params.id }, { image: { path, type } });
  await audit(c, "webproducts.image", "webproducts", c.params.id);
  return { ok: true };
});
route("GET", "webproducts/:id/image", "site:write", async (c) => {
  const p = await (await scoped(c, "webproducts")).must(c.params.id, {}, "Product");
  const f = p.image && (await readFile(p.image.path));
  if (!f) throw new HttpError(404, "No image");
  return send(f, p.image.type);
});

// ---- public: no sign-in ----
route("GET", "public/image/:key", "none", async (c) => {
  const t = await siteTenant();
  if (!t) throw new HttpError(404, "Not found");
  const d = await db();
  const entry = c.params.key === "logo" ? t.logo : (await d.collection<Doc>("sites").findOne({ _id: t._id as never }))?.images?.[c.params.key];
  const f = entry && ["logo", "hero", "about"].includes(c.params.key) ? await readFile(entry.path) : null;
  if (!f) throw new HttpError(404, "No image");
  return send(f, entry.type, true);
});
route("GET", "public/product-image/:id", "none", async (c) => {
  const t = await siteTenant();
  const p = t && (await (await db()).collection<Doc>("webproducts").findOne({ _id: c.params.id, tenantId: t._id, published: true }));
  const f = p?.image && (await readFile(p.image.path));
  if (!f) throw new HttpError(404, "No image");
  return send(f, p.image.type, true);
});

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
route("POST", "public/enquiries", "none", async (c) => {
  const t = await siteTenant();
  if (!t) throw new HttpError(404, "Not found");
  const b = await body(c, z.strictObject({
    kind: z.enum(["quote", "contact"]), name: text(80), phone, email, company: opt(100), city: opt(80), message: opt(3000),
    website: z.string().max(200).default(""), // hidden field that only bots fill in
  }));
  if (b.website) return { ok: true };
  if (!b.phone && !b.email) throw new HttpError(422, "Please check the highlighted fields", [{ field: "phone", message: "Give a phone number or an email so we can reply" }]);
  if (b.kind === "quote" && b.message.trim().length < 5) throw new HttpError(422, "Please check the highlighted fields", [{ field: "message", message: "Tell us what you need" }]);
  await rateLimit(`enquiry:${c.ip}`, 5, 600);
  await rateLimit(`enquiry:${t._id}`, 200, 3600);
  const tc = { tenantId: t._id as string };
  const { website: _bot, ...clean } = b;
  const enquiry = await (await scoped(tc, "enquiries")).insert({ ...clean, status: "new", source: "website" });
  const who = b.company ? `${b.name} (${b.company})` : b.name;
  const deal = await (await scoped(tc, "deals")).insert({ title: `Website ${b.kind === "quote" ? "quote request" : "enquiry"}: ${who}`.slice(0, 120), customerId: "", leadName: b.name, valuePaise: 0, stage: "new", ownerId: "", notes: [b.phone && `Phone: ${b.phone}`, b.email && `Email: ${b.email}`, b.city && `City: ${b.city}`, b.message].filter(Boolean).join("\n").slice(0, 1000), enquiryId: enquiry._id });
  await (await scoped(tc, "followups")).insert({ type: "call", note: `Reply to website ${b.kind === "quote" ? "quote request" : "enquiry"} from ${who}`.slice(0, 500), customerId: "", dealId: deal._id, dueDate: today(), dueTime: "", ownerId: "", done: false });
  await audit({ ...c, tenantId: t._id as string }, "enquiry.received", "enquiries", enquiry._id);
  return { ok: true };
});

// ---- admin lists, through the same machinery as customers and items ----
const flag = z.boolean().default(true);
const order = z.number().int().min(0).max(9999).default(0);
/** Gives each record a web address that stays unique inside the company. */
const slugged = (col: string, field: string): Resource["check"] => async (c, d, existingId) => {
  const s = await scoped(c, col);
  const base = slugify(String(d[field]));
  let slug = base;
  for (let n = 2; await s.get({ slug, ...(existingId ? { _id: { $ne: existingId } } : {}) } as never); n++) slug = `${base}-${n}`;
  d.slug = slug;
};
const list: Resource[] = [
  { name: "webproducts", label: "Product", perm: "site:write", write: "site:write",
    schema: z.strictObject({ name: text(100), brand: opt(60), category: opt(60), summary: opt(300), description: opt(4000), uses: opt(1000), packSizes: opt(200), featured: z.boolean().default(false), published: flag, order }),
    search: ["name", "brand", "category"], sort: ["name", "category", "order"], filters: ["category", "brand", "published"], check: slugged("webproducts", "name") },
  { name: "webbrands", label: "Brand", perm: "site:write", write: "site:write",
    schema: z.strictObject({ name: text(80), summary: opt(400), website: url, published: flag, order }),
    search: ["name"], sort: ["name", "order"], filters: ["published"], check: slugged("webbrands", "name") },
  { name: "webguides", label: "Guide", perm: "site:write", write: "site:write",
    schema: z.strictObject({ title: text(120), category: z.enum(["Buying guide", "Product list", "Technical note"]), summary: opt(300), body: opt(12000), published: flag, order }),
    search: ["title", "category"], sort: ["title", "category", "order"], filters: ["category", "published"], check: slugged("webguides", "title") },
  { name: "webpages", label: "Page", perm: "site:write", write: "site:write",
    schema: z.strictObject({ title: text(100), body: opt(12000), showInNav: z.boolean().default(false), published: flag, order }),
    search: ["title"], sort: ["title", "order"], filters: ["published"], check: slugged("webpages", "title") },
  { name: "enquiries", label: "Enquiry", perm: "crm:read", write: "crm:write",
    schema: z.strictObject({ kind: z.enum(["quote", "contact"]), name: text(80), phone, email, company: opt(100), city: opt(80), message: opt(3000), status: z.enum(["new", "contacted", "closed"]) }),
    search: ["name", "company", "phone", "email", "message"], sort: ["name", "status"], filters: ["status", "kind"] },
];
registerResources(list);
