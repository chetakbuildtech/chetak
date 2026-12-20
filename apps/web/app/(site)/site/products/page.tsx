import type { Metadata } from "next";
import Link from "next/link";
import { need, Hero, CtaBand, ProductCard, BrandCard } from "@/src/site/parts";
import { pub } from "@/src/lib/site";
import { Stagger, StaggerItem, SplitHeading } from "@/src/site/motion";
export const metadata: Metadata = { title: "Products" };
export default async function Products({ searchParams }: { searchParams: Promise<{ category?: string; q?: string; brand?: string }> }) {
  const s = await need();
  const { category = "", q = "", brand = "" } = await searchParams;
  const id = s.tenant._id as string;
  const all = await (await pub("webproducts", id)).toArray();
  const cats = [...new Set(all.map((p) => p.category as string).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase().slice(0, 60), b = brand.trim().toLowerCase().slice(0, 60);
  const shown = all.filter((p) => (!category || p.category === category) && (!b || String(p.brand ?? "").toLowerCase() === b) && (!needle || `${p.name} ${p.category} ${p.brand} ${p.summary}`.toLowerCase().includes(needle)));
  const brands = await (await pub("webbrands", id)).toArray();
  const href = (c: string) => `${s.base}/products${c ? `?category=${encodeURIComponent(c)}` : ""}`;
  const filtered = !!(category || needle || b);
  return (
    <>
      <Hero eyebrow="Products" title="Products" text="Construction chemicals and building materials, ready to supply." />
      <section className="sx-sec"><div className="sx-wrap">
        <form className="sx-filter" method="get" action={`${s.base}/products`}>
          <input name="q" defaultValue={q} placeholder="Search products" aria-label="Search products" maxLength={60} />
          {category && <input type="hidden" name="category" value={category} />}
          {brand && <input type="hidden" name="brand" value={brand} />}
          <button className="sx-btn">Search</button>
        </form>
        <div className="sx-pills" role="navigation" aria-label="Categories">
          <Link href={href("")} className={!category ? "on" : ""}>All <em>{all.length}</em></Link>
          {cats.map((c) => <Link key={c} href={href(c)} className={category === c ? "on" : ""}>{c} <em>{all.filter((p) => p.category === c).length}</em></Link>)}
        </div>
        {filtered && <p className="sx-result">{shown.length} {shown.length === 1 ? "product" : "products"}{brand ? <> from <b>{brand}</b></> : null}{q ? <> matching <b>“{q}”</b></> : null}. <Link href={`${s.base}/products`}>Clear filters</Link></p>}
        {shown.length === 0 ? (
          <div className="sx-none"><h3>Nothing listed here yet</h3><p>We may still be able to supply it. Tell us what you need and we will come back with a quote.</p><Link className="sx-btn" href={`${s.base}/request-quote?topic=${encodeURIComponent(brand || q || category || "Products")}`}>Request a quote</Link></div>
        ) : <Stagger className="sx-grid">{shown.map((p) => <StaggerItem key={p._id as string}><ProductCard p={p} base={s.base} /></StaggerItem>)}</Stagger>}
      </div></section>
      {brands.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="Brands" /></div><Stagger className="sx-brands" stagger={0.05}>{brands.map((x) => <StaggerItem key={x._id as string}><BrandCard b={x} base={s.base} /></StaggerItem>)}</Stagger></div></section>}
      <CtaBand s={s} />
    </>
  );
}
