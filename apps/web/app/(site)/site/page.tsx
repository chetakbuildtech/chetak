import Link from "next/link";
import { need, CtaBand } from "@/src/site/parts";
import { pub } from "@/src/lib/site";

export default async function Home() {
  const s = await need();
  const c = s.content, id = s.tenant._id as string;
  const products = await (await pub("webproducts", id, { featured: true })).limit(6).toArray();
  const shown = products.length ? products : await (await pub("webproducts", id)).limit(6).toArray();
  const brands = await (await pub("webbrands", id)).toArray();
  const guides = await (await pub("webguides", id)).limit(3).toArray();
  const ld = { "@context": "https://schema.org", "@type": "LocalBusiness", name: s.tenant.name, description: c.seo.description, telephone: c.brand.phone || undefined, email: c.brand.email || undefined, address: c.brand.address || undefined };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <section className="sx-hero">
        <div className="sx-wrap sx-hero-grid">
          <div>
            {c.hero.eyebrow && <div className="sx-eyebrow">{c.hero.eyebrow}</div>}
            <h1>{c.hero.title}</h1>
            <p>{c.hero.text}</p>
            <div className="sx-actions">
              {c.hero.primaryLabel && <Link className="sx-btn" href={`${s.base}/request-quote`}>{c.hero.primaryLabel}</Link>}
              {c.hero.secondaryLabel && <Link className="sx-btn sx-btn-ghost" href={`${s.base}/products`}>{c.hero.secondaryLabel}</Link>}
            </div>
          </div>
          {s.hasHero && /* eslint-disable-next-line @next/next/no-img-element */ <img className="sx-hero-img" src={`/api/v1/public/image/hero?v=${s.v}`} alt="" />}
        </div>
      </section>
      {c.stats.length > 0 && <section className="sx-stats"><div className="sx-wrap">{c.stats.map((x) => <div key={x.label}><b>{x.value}</b><span>{x.label}</span></div>)}</div></section>}
      {c.solutions.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><h2>Solutions for every stage of a project</h2><Link href={`${s.base}/solutions`}>All solutions</Link></div>
          <div className="sx-grid">{c.solutions.map((x, i) => <article className="sx-card" key={x.title}><span className="sx-num">{String(i + 1).padStart(2, "0")}</span><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
        </div></section>
      )}
      {shown.length > 0 && (
        <section className="sx-sec sx-alt"><div className="sx-wrap">
          <div className="sx-head"><h2>Products</h2><Link href={`${s.base}/products`}>View all products</Link></div>
          <div className="sx-grid">{shown.map((p) => (
            <Link className="sx-card sx-prod" key={p._id as string} href={`${s.base}/products/${p.slug}`}>
              {p.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt="" loading="lazy" />}
              {p.category && <span className="sx-tag">{p.category}</span>}<h3>{p.name}</h3><p>{p.summary}</p>
            </Link>))}</div>
        </div></section>
      )}
      {brands.length > 0 && <section className="sx-sec"><div className="sx-wrap"><div className="sx-head"><h2>Brands we supply</h2></div><div className="sx-brands">{brands.map((b) => <div key={b._id as string} className="sx-brand"><b>{b.name}</b>{b.summary && <span>{b.summary}</span>}</div>)}</div></div></section>}
      {c.why.length > 0 && (
        <section className="sx-sec sx-dark"><div className="sx-wrap">
          <div className="sx-head"><h2>Why customers choose us</h2></div>
          <div className="sx-grid">{c.why.map((x) => <article className="sx-card" key={x.title}><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
        </div></section>
      )}
      {c.sectors.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><h2>Sectors we serve</h2></div>
          <div className="sx-grid sx-small">{c.sectors.map((x) => <article className="sx-card" key={x.title}><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
        </div></section>
      )}
      {c.clients.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><h2>Trusted by</h2></div><div className="sx-chips">{c.clients.map((x) => <span key={x}>{x}</span>)}</div></div></section>}
      {guides.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><h2>Buying guides</h2><Link href={`${s.base}/resources`}>All resources</Link></div>
          <div className="sx-grid">{guides.map((g) => <Link className="sx-card" key={g._id as string} href={`${s.base}/resources/${g.slug}`}><span className="sx-tag">{g.category}</span><h3>{g.title}</h3><p>{g.summary}</p></Link>)}</div>
        </div></section>
      )}
      <CtaBand s={s} />
    </>
  );
}
