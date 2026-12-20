import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "./site.css";
import { loadSite } from "@/src/lib/site";

export const dynamic = "force-dynamic";
export const viewport: Viewport = { width: "device-width", initialScale: 1 };
export async function generateMetadata(): Promise<Metadata> {
  const s = await loadSite();
  if (!s) return { title: "Not found", robots: { index: false } };
  return { title: { default: s.content.seo.title || s.tenant.name, template: `%s | ${s.tenant.name}` }, description: s.content.seo.description, icons: s.hasLogo ? { icon: "/api/v1/public/image/logo" } : undefined };
}
export default function SiteRoot({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
