import Link from "next/link";
import { need, CtaBand } from "@/src/site/parts";
import { pub } from "@/src/lib/site";
import { HeroArt, ProductArt, SolutionIcon } from "@/src/site/art";
import { HeroParallax, Magnetic, Reveal, SplitHeading, Stagger, StaggerItem, Counter } from "@/src/site/motion";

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
        <div className="sx-blob sx-blob-a" aria-hidden="true" /><div className="sx-blob sx-blob-b" aria-hidden="true" />
        <HeroParallax image={s.hasHero ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="sx-hero-img" src={`/api/v1/public/image/hero?v=${s.v}`} alt="" /> : <HeroArt />}>
          <div>
            {c.hero.eyebrow && <Reveal y={12}><div className="sx-eyebrow">{c.hero.eyebrow}</div></Reveal>}
            <SplitHeading as="h1" text={c.hero.title} immediate delay={0.1} />
            <Reveal y={16} delay={0.45}><p>{c.hero.text}</p></Reveal>
            <Reveal y={16} delay={0.6}><div className="sx-actions">
              {c.hero.primaryLabel && <Magnetic><Link className="sx-btn" href={`${s.base}/request-quote`}>{c.hero.primaryLabel}</Link></Magnetic>}
              {c.hero.secondaryLabel && <Magnetic><Link className="sx-btn sx-btn-ghost" href={`${s.base}/products`}>{c.hero.secondaryLabel}</Link></Magnetic>}
            </div></Reveal>
          </div>
        </HeroParallax>
      </section>
      {c.stats.length > 0 && <section className="sx-stats"><Stagger className="sx-wrap" stagger={0.1}>{c.stats.map((x) => <StaggerItem key={x.label}><div><Counter value={x.value} /><span>{x.label}</span></div></StaggerItem>)}</Stagger></section>}
      {c.solutions.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><SplitHeading text="Solutions for every stage of a project" /><Link href={`${s.base}/solutions`}>All solutions</Link></div>
          <Stagger className="sx-grid">{c.solutions.map((x, i) => <StaggerItem key={x.title}><article className="sx-card"><SolutionIcon i={i} /><span className="sx-num">{String(i + 1).padStart(2, "0")}</span><h3>{x.title}</h3><p>{x.text}</p></article></StaggerItem>)}</Stagger>
        </div></section>
      )}
      {shown.length > 0 && (
        <section className="sx-sec sx-alt"><div className="sx-wrap">
          <div className="sx-head"><SplitHeading text="Products" /><Link href={`${s.base}/products`}>View all products</Link></div>
          <Stagger className="sx-grid">{shown.map((p) => (
            <StaggerItem key={p._id as string}><Link data-cursor="View" className="sx-card sx-prod" href={`${s.base}/products/${p.slug}`}>
              {p.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt="" loading="lazy" /> : <ProductArt name={p.name} category={p.category} />}
              {p.category && <span className="sx-tag">{p.category}</span>}<h3>{p.name}</h3><p>{p.summary}</p>
            </Link></StaggerItem>))}</Stagger>
        </div></section>
      )}
      {brands.length > 0 && <section className="sx-sec"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="Brands we supply" /></div><Stagger className="sx-brands" stagger={0.05}>{brands.map((b) => <StaggerItem key={b._id as string}><div className="sx-brand"><b>{b.name}</b>{b.summary && <span>{b.summary}</span>}</div></StaggerItem>)}</Stagger></div></section>}
      {c.why.length > 0 && (
        <section className="sx-sec sx-dark"><div className="sx-wrap">
          <div className="sx-head"><SplitHeading text="Why customers choose us" /></div>
          <Stagger className="sx-grid">{c.why.map((x) => <StaggerItem key={x.title}><article className="sx-card"><h3>{x.title}</h3><p>{x.text}</p></article></StaggerItem>)}</Stagger>
        </div></section>
      )}
      {c.sectors.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><SplitHeading text="Sectors we serve" /></div>
          <Stagger className="sx-grid sx-small">{c.sectors.map((x) => <StaggerItem key={x.title}><article className="sx-card"><h3>{x.title}</h3><p>{x.text}</p></article></StaggerItem>)}</Stagger>
        </div></section>
      )}
      {c.clients.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="Trusted by" /></div><Stagger className="sx-chips" stagger={0.04}>{c.clients.map((x) => <StaggerItem key={x}><span>{x}</span></StaggerItem>)}</Stagger></div></section>}
      {guides.length > 0 && (
        <section className="sx-sec"><div className="sx-wrap">
          <div className="sx-head"><SplitHeading text="Buying guides" /><Link href={`${s.base}/resources`}>All resources</Link></div>
          <Stagger className="sx-grid">{guides.map((g) => <StaggerItem key={g._id as string}><Link data-cursor="Read" className="sx-card" href={`${s.base}/resources/${g.slug}`}><span className="sx-tag">{g.category}</span><h3>{g.title}</h3><p>{g.summary}</p></Link></StaggerItem>)}</Stagger>
        </div></section>
      )}
      <CtaBand s={s} />
    </>
  );
}
