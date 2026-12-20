import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { need, Crumbs, Rich, CtaBand } from "@/src/site/parts";
import { ShareButton } from "@/src/site/menu";
import { Reveal } from "@/src/site/motion";
import { mongo } from "@/src/lib/core";
import { pub } from "@/src/lib/site";
import type { Doc } from "@/src/lib/api";
const find = async (tenantId: string, slug: string) => (await mongo()).db.collection<Doc>("webguides").findOne({ tenantId, slug, published: true });
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await need(); const g = await find(s.tenant._id as string, (await params).slug);
  return g ? { title: g.title, description: g.summary } : {};
}
export default async function Guide({ params }: { params: Promise<{ slug: string }> }) {
  const s = await need(); const g = await find(s.tenant._id as string, (await params).slug);
  if (!g) notFound();
  const more = await (await pub("webguides", s.tenant._id as string, { slug: { $ne: g.slug } })).limit(3).toArray();
  return (
    <>
      <Crumbs base={s.base} items={[["/resources", "Resources"], ["", g.title]]} />
      <article className="sx-sec"><div className="sx-wrap sx-narrow">
        <span className="sx-tag">{g.category}</span><h1>{g.title}</h1><p className="sx-lead">{g.summary}</p>
        <div className="sx-actions"><Link className="sx-btn" href={`${s.base}/request-quote?topic=${encodeURIComponent(g.title)}`}>Ask us about this</Link><ShareButton title={g.title} /></div>
        <Rich text={g.body ?? ""} />
      </div></article>
      {more.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><h2>More to read</h2><Link href={`${s.base}/resources`}>All resources</Link></div><Reveal><div className="sx-grid">{more.map((m) => <Link key={m._id as string} className="sx-card sx-guide" href={`${s.base}/resources/${m.slug}`}><span className="sx-tag">{m.category}</span><h3>{m.title}</h3><p>{m.summary}</p><span className="sx-more">Read guide <i aria-hidden="true">→</i></span></Link>)}</div></Reveal></div></section>}
      <CtaBand s={s} />
    </>
  );
}
