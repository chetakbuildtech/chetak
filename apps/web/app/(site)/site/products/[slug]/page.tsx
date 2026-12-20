import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { need, Crumbs, Rich, CtaBand, ProductCard } from "@/src/site/parts";
import { ProductArt } from "@/src/site/art";
import { ShareButton } from "@/src/site/menu";
import { Stagger, StaggerItem, SplitHeading } from "@/src/site/motion";
import { mongo } from "@/src/lib/core";
import { pub } from "@/src/lib/site";
import type { Doc } from "@/src/lib/api";

const find = async (tenantId: string, slug: string) => (await mongo()).db.collection<Doc>("webproducts").findOne({ tenantId, slug, published: true });
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  return p ? { title: p.name, description: p.summary } : {};
}
export default async function Product({ params }: { params: Promise<{ slug: string }> }) {
  const s = await need(); const p = await find(s.tenant._id as string, (await params).slug);
  if (!p) notFound();
  const uses = String(p.uses ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  const b = s.content.brand;
  const tel = b.phone.replace(/[^\d+]/g, "");
  const related = (await (await pub("webproducts", s.tenant._id as string, { category: p.category, slug: { $ne: p.slug } })).limit(3).toArray());
  const ask = `${s.base}/request-quote?product=${encodeURIComponent(p.name)}`;
  return (
    <>
      <Crumbs base={s.base} items={[["/products", "Products"], ...(p.category ? [[`/products?category=${encodeURIComponent(p.category)}`, p.category] as [string, string]] : []), ["", p.name]]} />
      <section className="sx-sec"><div className="sx-wrap sx-detail">
        <div>
          {p.category && <span className="sx-tag">{p.category}</span>}
          <SplitHeading as="h1" text={p.name} immediate />{p.brand && <p className="sx-brandline">{p.brand}</p>}
          <p className="sx-lead">{p.summary}</p>
          <div className="sx-actions sx-detail-actions">
            <Link className="sx-btn" href={ask}>Request a quote</Link>
            {b.phone && <a className="sx-btn sx-btn-ghost" href={`tel:${tel}`}>Call us</a>}
            {b.whatsapp && <a className="sx-btn sx-btn-ghost" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${b.whatsapp}?text=${encodeURIComponent(`Hello, I would like a quote for ${p.name}`)}`}>WhatsApp</a>}
            <ShareButton title={p.name} />
          </div>
          {p.description && <Rich text={p.description} />}
          {uses.length > 0 && <><h2>Where it is used</h2><ul className="sx-list sx-ticks">{uses.map((u) => <li key={u}>{u}</li>)}</ul></>}
        </div>
        <aside className="sx-side">
          {p.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt={p.name} /> : <ProductArt name={p.name} category={p.category} />}
          {p.packSizes && <div className="sx-fact"><span>Pack sizes</span><b>{p.packSizes}</b></div>}
          {p.category && <div className="sx-fact"><span>Category</span><b>{p.category}</b></div>}
          <Link className="sx-btn" href={ask}>Get a quote</Link>
          <Link className="sx-back" href={`${s.base}/products`}>← All products</Link>
        </aside>
      </div></section>
      {related.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="You may also need" /></div><Stagger className="sx-grid">{related.map((r) => <StaggerItem key={r._id as string}><ProductCard p={r} base={s.base} /></StaggerItem>)}</Stagger></div></section>}
      <CtaBand s={s} />
    </>
  );
}
