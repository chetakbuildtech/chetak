import type { Metadata } from "next";
import Link from "next/link";
import { need, Hero, CtaBand } from "@/src/site/parts";
import { pub } from "@/src/lib/site";
import { ProductArt } from "@/src/site/art";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "Products" };
export default async function Products({ searchParams }: { searchParams: Promise<{ category?: string; q?: string }> }) {
  const s = await need();
  const { category = "", q = "" } = await searchParams;
  const id = s.tenant._id as string;
  const all = await (await pub("webproducts", id)).toArray();
  const cats = [...new Set(all.map((p) => p.category as string).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase().slice(0, 60);
  const shown = all.filter((p) => (!category || p.category === category) && (!needle || `${p.name} ${p.category} ${p.brand} ${p.summary}`.toLowerCase().includes(needle)));
  const brands = await (await pub("webbrands", id)).toArray();
  return (
    <>
      <Hero eyebrow="Products" title="Products" text="Construction chemicals and building materials, ready to supply." />
      <section className="sx-sec"><div className="sx-wrap">
        <form className="sx-filter" method="get">
          <input name="q" defaultValue={q} placeholder="Search products" aria-label="Search products" maxLength={60} />
          <select name="category" defaultValue={category} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          <button className="sx-btn">Search</button>
        </form>
        {shown.length === 0 ? <p className="sx-empty">No products match. <Link href={`${s.base}/products`}>Clear filters</Link></p> : (
          <Stagger className="sx-grid">{shown.map((p) => (
            <StaggerItem key={p._id as string}><Link data-cursor="View" className="sx-card sx-prod" href={`${s.base}/products/${p.slug}`}>
              {p.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt="" loading="lazy" /> : <ProductArt name={p.name} category={p.category} />}
              {p.category && <span className="sx-tag">{p.category}</span>}<h3>{p.name}</h3>{p.brand && <small>{p.brand}</small>}<p>{p.summary}</p>
            </Link></StaggerItem>))}</Stagger>)}
      </div></section>
      {brands.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="Brands" /></div><Stagger className="sx-brands" stagger={0.05}>{brands.map((b) => <StaggerItem key={b._id as string}><div className="sx-brand"><b>{b.name}</b>{b.summary && <span>{b.summary}</span>}</div></StaggerItem>)}</Stagger></div></section>}
      <CtaBand s={s} />
    </>
  );
}
