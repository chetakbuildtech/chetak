import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadSite, siteBase } from "../lib/site";
import { Reveal, SplitHeading, Magnetic } from "./motion";
import { MobileMenu, ToTop } from "./menu";
import Logo from "./logo";
import { ProductArt } from "./art";

export async function need() {
  const s = await loadSite();
  const base = await siteBase();
  // on the domain root an unpublished site should send people to the sign-in, not a dead end
  if (!s) { if (base === "") redirect("/login"); notFound(); }
  return { ...s, base };
}
export type Site = Awaited<ReturnType<typeof need>>;

/** Plain text with a few simple marks: blank line = new paragraph, "## " = heading, "- " = bullet. Never raw HTML. */
export function Rich({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="rich">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        const out: React.ReactNode[] = [];
        let list: string[] = [];
        const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`}>{list.map((l, j) => <li key={j}>{l}</li>)}</ul>); list = []; } };
        for (const l of lines) {
          if (l.startsWith("- ")) list.push(l.slice(2));
          else if (l.startsWith("## ")) { flush(); out.push(<h2 key={`h${out.length}`}>{l.slice(3)}</h2>); }
          else { flush(); out.push(<p key={`p${out.length}`}>{l}</p>); }
        }
        flush();
        return <div key={i}>{out}</div>;
      })}
    </div>
  );
}

const tel = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;

export function Header({ s }: { s: Site }) {
  const { content: c, tenant: t, base } = s;
  const links: [string, string][] = [["", "Home"], ["/about", "About"], ["/products", "Products"], ["/solutions", "Solutions"], ["/resources", "Resources"], ...s.nav.map((n) => [`/p/${n.slug}`, n.title] as [string, string]), ["/contact", "Contact"]];
  return (
    <header className="sx-header">
      {(c.brand.phone || c.brand.email) && (
        <div className="sx-top"><div className="sx-wrap">
          <span>{c.brand.hours}</span>
          <span>{c.brand.phone && <a href={tel(c.brand.phone)}>{c.brand.phone}</a>}{c.brand.email && <a href={`mailto:${c.brand.email}`}>{c.brand.email}</a>}</span>
        </div></div>
      )}
      <div className="sx-wrap sx-bar">
        <Link href={base || "/"} className="sx-logo" aria-label={`${t.name} home`}>
          {s.hasLogo ? <Logo name={t.name} tagline={c.brand.tagline} /> : <><span className="sx-mark">{t.name.slice(0, 1)}</span><span><b>{t.name}</b>{c.brand.tagline && <small>{c.brand.tagline}</small>}</span></>}
        </Link>
        <nav className="sx-desk" aria-label="Main">
          {links.map(([h, l]) => <Link key={h || "home"} href={`${base}${h}` || "/"}>{l}</Link>)}
          <Link href={`${base}/request-quote`} className="sx-btn sx-nav-cta">Request a quote</Link>
        </nav>
        <MobileMenu>
          <nav aria-label="Mobile">
            {links.map(([h, l]) => <Link key={h || "home"} href={`${base}${h}` || "/"}>{l}</Link>)}
            <Link href={`${base}/request-quote`} className="sx-btn sx-nav-cta">Request a quote</Link>
          </nav>
        </MobileMenu>
      </div>
    </header>
  );
}

export function Footer({ s }: { s: Site }) {
  const { content: c, tenant: t, base } = s;
  const social: [string, string][] = ([["Facebook", c.brand.facebook], ["Instagram", c.brand.instagram], ["LinkedIn", c.brand.linkedin], ["YouTube", c.brand.youtube]] as [string, string][]).filter(([, u]) => u);
  return (
    <footer className="sx-footer">
      <div className="sx-wrap sx-fgrid">
        <div>
          <b className="sx-fname">{t.name}</b>
          <p>{c.brand.tagline}</p>
          {c.brand.since && <p>Serving customers since {c.brand.since}</p>}
        </div>
        <div>
          <h3>Explore</h3>
          {[["/about", "About"], ["/products", "Products"], ["/solutions", "Solutions"], ["/resources", "Resources"], ["/contact", "Contact"], ["/request-quote", "Request a quote"]].map(([h, l]) => <Link key={h} href={`${base}${h}`}>{l}</Link>)}
        </div>
        <div>
          <h3>Contact</h3>
          {c.brand.address && <p className="sx-pre">{c.brand.address}</p>}
          {c.brand.phone && <a href={tel(c.brand.phone)}>{c.brand.phone}</a>}
          {c.brand.phone2 && <a href={tel(c.brand.phone2)}>{c.brand.phone2}</a>}
          {c.brand.email && <a href={`mailto:${c.brand.email}`}>{c.brand.email}</a>}
          {t.gstin && <p>GSTIN: {t.gstin}</p>}
        </div>
        {social.length > 0 && <div><h3>Follow</h3>{social.map(([l, u]) => <a key={l} href={u} rel="noopener noreferrer" target="_blank">{l}</a>)}</div>}
      </div>
      <div className="sx-wrap sx-copy">© {new Date().getFullYear()} {t.name}. All rights reserved.</div>
      <ToTop />{c.brand.whatsapp && <a className="sx-wa" href={`https://wa.me/${c.brand.whatsapp}`} rel="noopener noreferrer" target="_blank" aria-label="Chat on WhatsApp">WhatsApp</a>}
    </footer>
  );
}

export function Hero({ eyebrow, title, text }: { eyebrow?: string; title: string; text?: string }) {
  return <section className="sx-pagehead"><div className="sx-wrap">{eyebrow && <div className="sx-eyebrow">{eyebrow}</div>}<SplitHeading as="h1" text={title} immediate />{text && <Reveal y={16} delay={0.3}><p>{text}</p></Reveal>}</div></section>;
}

export function Crumbs({ base, items }: { base: string; items: [string, string][] }) {
  return <nav className="sx-crumbs sx-wrap" aria-label="Breadcrumb"><Link href={base || "/"}>Home</Link>{items.map(([h, l]) => <span key={l}> / {h ? <Link href={`${base}${h}`}>{l}</Link> : l}</span>)}</nav>;
}

export const CtaBand = ({ s }: { s: Site }) => (
  <section className="sx-cta"><div className="sx-wrap"><Reveal><h2>{s.content.cta.title}</h2><p>{s.content.cta.text}</p></Reveal><Reveal delay={0.15}><Magnetic><Link className="sx-btn sx-btn-light" href={`${s.base}/request-quote`}>Request a quote</Link></Magnetic></Reveal></div></section>
);

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export function ProductCard({ p, base }: { p: Doc; base: string }) {
  return (
    <article className="sx-card sx-prod" data-cursor="View">
      <div className="sx-prod-media">
        {p.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={`/api/v1/public/product-image/${p._id}`} alt="" loading="lazy" /> : <ProductArt name={p.name} category={p.category} />}
        {p.category && <span className="sx-tag sx-tag-float">{p.category}</span>}
      </div>
      <div className="sx-prod-body">
        <h3><Link className="sx-stretch" href={`${base}/products/${p.slug}`}>{p.name}</Link></h3>
        {p.brand && <small className="sx-brandline">{p.brand}</small>}
        <p>{p.summary}</p>
      </div>
      <div className="sx-foot"><span className="sx-more">View details <i aria-hidden="true">→</i></span><Link className="sx-mini" href={`${base}/request-quote?product=${encodeURIComponent(p.name)}`}>Get quote</Link></div>
    </article>
  );
}

export function BrandCard({ b, base }: { b: Doc; base: string }) {
  const ext = !!b.website;
  const href = ext ? b.website : `${base}/products?brand=${encodeURIComponent(b.name)}`;
  const inner = <><span className="sx-mono" aria-hidden="true">{String(b.name).slice(0, 2)}</span><span><b>{b.name}</b>{b.summary && <span className="sx-sub">{b.summary}</span>}</span><i aria-hidden="true" className="sx-arrow">→</i></>;
  return ext ? <a className="sx-brand" href={href} target="_blank" rel="noopener noreferrer">{inner}</a> : <Link className="sx-brand" href={href}>{inner}</Link>;
}

export function ActionCard({ title, text, href, icon, num }: { title: string; text: string; href: string; icon?: React.ReactNode; num?: string }) {
  return (
    <article className="sx-card sx-feature">
      {icon && <div className="sx-ico">{icon}</div>}
      {num && <span className="sx-num">{num}</span>}
      <h3>{title}</h3><p>{text}</p>
      <Link className="sx-more" href={href}>Ask about this <i aria-hidden="true">→</i></Link>
    </article>
  );
}
