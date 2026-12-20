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
const hex = (v?: string) => (v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : "");
export default async function SiteRoot({ children }: { children: React.ReactNode }) {
  const b = (await loadSite())?.content.brand;
  const [c1, c2, dk] = [hex(b?.color), hex(b?.color2), hex(b?.dark)];
  const css = [c1 && `--gold:${c1};--gold2:${c1};`, c2 && `--orange:${c2};`, (c1 || c2) && `--grad:linear-gradient(135deg,${c1 || "#D4AF37"},${c2 || "#FF6B35"});`, dk && `--ink:${dk};`].filter(Boolean).join("");
  return <html lang="en">{css && <head><style>{`:root{${css}}`}</style></head>}<body>{children}</body></html>;
}
