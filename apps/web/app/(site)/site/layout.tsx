import { need, Header, Footer } from "@/src/site/parts";
export default async function SiteShell({ children }: { children: React.ReactNode }) {
  const s = await need();
  return <><a className="sx-skip" href="#main">Skip to content</a><Header s={s} /><main id="main">{children}</main><Footer s={s} /></>;
}
