import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { need, Hero, Rich, CtaBand } from "@/src/site/parts";
import { mongo } from "@/src/lib/core";
import type { Doc } from "@/src/lib/api";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
const find = async (tenantId: string, slug: string) => (await mongo()).db.collection<Doc>("webpages").findOne({ tenantId, slug, published: true });
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  return p ? { title: p.title } : {};
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  if (!p) notFound();
  return <><Hero title={p.title} /><section className="sx-sec"><div className="sx-wrap sx-narrow"><Rich text={p.body ?? ""} /></div></section><CtaBand s={s} /></>;
}
