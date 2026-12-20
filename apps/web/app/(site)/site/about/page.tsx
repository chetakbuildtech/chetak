import type { Metadata } from "next";
import { need, Hero, Rich, CtaBand } from "@/src/site/parts";
export const metadata: Metadata = { title: "About us" };
export default async function About() {
  const s = await need(); const a = s.content.about;
  return (
    <>
      <Hero eyebrow="About us" title={a.title} text={a.intro} />
      <section className="sx-sec"><div className="sx-wrap sx-about">
        <div><Rich text={a.body} /></div>
        {s.hasAbout && /* eslint-disable-next-line @next/next/no-img-element */ <img className="sx-about-img" src={`/api/v1/public/image/about?v=${s.v}`} alt="" loading="lazy" />}
      </div></section>
      {(a.mission || a.vision) && <section className="sx-sec sx-alt"><div className="sx-wrap sx-grid sx-two-col">{a.mission && <article className="sx-card"><h3>Our mission</h3><p>{a.mission}</p></article>}{a.vision && <article className="sx-card"><h3>Our vision</h3><p>{a.vision}</p></article>}</div></section>}
      {a.values.length > 0 && <section className="sx-sec"><div className="sx-wrap"><div className="sx-head"><h2>What we stand for</h2></div><div className="sx-grid">{a.values.map((v) => <article className="sx-card" key={v.title}><h3>{v.title}</h3><p>{v.text}</p></article>)}</div></div></section>}
      <CtaBand s={s} />
    </>
  );
}
