import type { Metadata } from "next";
import Link from "next/link";
import { SolutionIcon } from "@/src/site/art";
import { need, Hero, CtaBand, ActionCard } from "@/src/site/parts";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "Solutions" };
export default async function Solutions() {
  const s = await need(); const c = s.content;
  return (
    <>
      <Hero eyebrow="Solutions" title="Solutions across every stage of a project" text="From the foundation to the finishing coat, find the materials that suit each stage of your build." />
      <section className="sx-sec"><div className="sx-wrap"><Stagger className="sx-grid">{c.solutions.map((x, i) => <StaggerItem key={x.title}><ActionCard title={x.title} text={x.text} icon={<SolutionIcon i={i} />} num={String(i + 1).padStart(2, "0")} href={`${s.base}/request-quote?topic=${encodeURIComponent(x.title)}`} /></StaggerItem>)}</Stagger></div></section>
      {c.sectors.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="Sectors we serve" /></div><Stagger className="sx-grid sx-small">{c.sectors.map((x) => <StaggerItem key={x.title}><Link className="sx-card sx-tile" href={`${s.base}/request-quote?topic=${encodeURIComponent("Supply for " + x.title)}`}><h3>{x.title}</h3><p>{x.text}</p><span className="sx-more">Enquire <i aria-hidden="true">→</i></span></Link></StaggerItem>)}</Stagger></div></section>}
      <section className="sx-sec"><Reveal className="sx-wrap sx-actions"><Link className="sx-btn" href={`${s.base}/products`}>Browse products</Link><Link className="sx-btn sx-btn-ghost" href={`${s.base}/resources`}>Read buying guides</Link></Reveal></section>
      <CtaBand s={s} />
    </>
  );
}
