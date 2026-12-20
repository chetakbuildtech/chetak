import { need, Header, Footer } from "@/src/site/parts";
import { MotionProvider, Cursor, ScrollBar } from "@/src/site/motion";
export default async function SiteShell({ children }: { children: React.ReactNode }) {
  const s = await need();
  return <MotionProvider><a className="sx-skip" href="#main">Skip to content</a><Header s={s} /><ScrollBar /><main id="main">{children}</main><Footer s={s} /><Cursor /></MotionProvider>;
}
