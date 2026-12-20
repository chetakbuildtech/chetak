import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { need, Crumbs, Rich, CtaBand } from "@/src/site/parts";
import { mongo } from "@/src/lib/core";
import type { Doc } from "@/src/lib/api";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
const find = async (tenantId: string, slug: string) => (await mongo()).db.collection<Doc>("webguides").findOne({ tenantId, slug, published: true });
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await need(); const g = await find(s.tenant._id as string, (await params).slug);
  return g ? { title: g.title, description: g.summary } : {};
}
export default async function Guide({ params }: { params: Promise<{ slug: string }> }) {
  const s = await need(); const g = await find(s.tenant._id as string, (await params).slug);
  if (!g) notFound();
  return (
    <>
      <Crumbs base={s.base} items={[["/resources", "Resources"], ["", g.title]]} />
      <article className="sx-sec"><div className="sx-wrap sx-narrow"><span className="sx-tag">{g.category}</span><h1>{g.title}</h1><p className="sx-lead">{g.summary}</p><Rich text={g.body ?? ""} /></div></article>
      <CtaBand s={s} />
    </>
  );
}
