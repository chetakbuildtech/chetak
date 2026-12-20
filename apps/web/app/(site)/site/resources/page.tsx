import type { Metadata } from "next";
import Link from "next/link";
import { need, Hero } from "@/src/site/parts";
import { pub } from "@/src/lib/site";
export const metadata: Metadata = { title: "Resources" };
export default async function Resources() {
  const s = await need();
  const guides = await (await pub("webguides", s.tenant._id as string)).toArray();
  const cats = [...new Set(guides.map((g) => g.category as string))];
  return (
    <>
      <Hero eyebrow="Resources" title="Buying guides and product lists" text="Practical notes to help you choose the right material." />
      <section className="sx-sec"><div className="sx-wrap">
        {guides.length === 0 && <p className="sx-empty">Nothing here yet.</p>}
        {cats.map((cat) => (
          <div key={cat} className="sx-block"><div className="sx-head"><h2>{cat}</h2></div>
            <div className="sx-grid">{guides.filter((g) => g.category === cat).map((g) => <Link className="sx-card" key={g._id as string} href={`${s.base}/resources/${g.slug}`}><h3>{g.title}</h3><p>{g.summary}</p></Link>)}</div></div>))}
      </div></section>
    </>
  );
}
