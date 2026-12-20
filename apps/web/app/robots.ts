import type { MetadataRoute } from "next";
import { headers } from "next/headers";
export const dynamic = "force-dynamic";
export default async function robots(): Promise<MetadataRoute.Robots> {
  const h = await headers();
  const base = h.get("x-site-base") ?? "/site";
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  return { rules: [{ userAgent: "*", allow: base === "" ? "/" : "/site", disallow: ["/api/"] }], sitemap: `${origin}/sitemap.xml` };
}
