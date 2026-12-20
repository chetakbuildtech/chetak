import type { Metadata } from "next";
import Link from "next/link";
import { need, Hero, CtaBand } from "@/src/site/parts";
export const metadata: Metadata = { title: "Solutions" };
export default async function Solutions() {
  const s = await need(); const c = s.content;
  return (
    <>
      <Hero eyebrow="Solutions" title="Solutions across every stage of a project" text="From the foundation to the finishing coat, find the materials that suit each stage of your build." />
      <section className="sx-sec"><div className="sx-wrap"><div className="sx-grid">{c.solutions.map((x, i) => <article className="sx-card" key={x.title}><span className="sx-num">{String(i + 1).padStart(2, "0")}</span><h3>{x.title}</h3><p>{x.text}</p></article>)}</div></div></section>
      {c.sectors.length > 0 && <section className="sx-sec sx-alt"><div className="sx-wrap"><div className="sx-head"><h2>Sectors we serve</h2></div><div className="sx-grid sx-small">{c.sectors.map((x) => <article className="sx-card" key={x.title}><h3>{x.title}</h3><p>{x.text}</p></article>)}</div></div></section>}
      <section className="sx-sec"><div className="sx-wrap sx-actions"><Link className="sx-btn" href={`${s.base}/products`}>Browse products</Link><Link className="sx-btn sx-btn-ghost" href={`${s.base}/resources`}>Read buying guides</Link></div></section>
      <CtaBand s={s} />
    </>
  );
}
