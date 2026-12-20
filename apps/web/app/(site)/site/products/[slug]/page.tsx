import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { need, Crumbs, Rich, CtaBand } from "@/src/site/parts";
import { ProductArt } from "@/src/site/art";
import { mongo } from "@/src/lib/core";
import type { Doc } from "@/src/lib/api";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";

const find = async (tenantId: string, slug: string) => (await mongo()).db.collection<Doc>("webproducts").findOne({ tenantId, slug, published: true });
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  return p ? { title: p.name, description: p.summary } : {};
}
export default async function Product({ params }: { params: Promise<{ slug: string }> }) {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  if (!p) notFound();
  const uses = String(p.uses ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <>
      <Crumbs base={s.base} items={[["/products", "Products"], ["", p.name]]} />
      <section className="sx-sec"><div className="sx-wrap sx-detail">
        <div>
          {p.category && <span className="sx-tag">{p.category}</span>}
          <h1>{p.name}</h1>{p.brand && <p className="sx-brandline">{p.brand}</p>}
          <p className="sx-lead">{p.summary}</p>
          {p.description && <Rich text={p.description} />}
          {uses.length > 0 && <><h2>Where it is used</h2><ul className="sx-list">{uses.map((u) => <li key={u}>{u}</li>)}</ul></>}
        </div>
        <aside className="sx-side">
          {p.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt={p.name} /> : <ProductArt name={p.name} category={p.category} />}
          {p.packSizes && <p><b>Pack sizes</b><br />{p.packSizes}</p>}
          <Link className="sx-btn" href={`${s.base}/request-quote`}>Request a quote</Link>
        </aside>
      </div></section>
      <CtaBand s={s} />
    </>
  );
}
