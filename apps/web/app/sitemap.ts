import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { loadSite, pub } from "@/src/lib/site";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const s = await loadSite();
  if (!s) return [];
  const h = await headers();
  const base = h.get("x-site-base") ?? "/site";
  const o = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}${base}`;
  const urls = ["", "/about", "/products", "/solutions", "/resources", "/contact", "/request-quote"].map((p) => o + p);
  for (const [col, dir] of [["webproducts", "products"], ["webguides", "resources"], ["webpages", "p"]] as const) {
    for (const d of await (await pub(col, s.tenant._id as string)).toArray()) urls.push(`${o}/${dir}/${d.slug}`);
  }
  return urls.map((url) => ({ url }));
}
