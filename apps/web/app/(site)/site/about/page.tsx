import type { Metadata } from "next";
import { AboutArt } from "@/src/site/art";
import { need, Hero, Rich, CtaBand } from "@/src/site/parts";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "About us" };
export default async function About() {
  const s = await need(); const a = s.content.about;
  return (
    <>
      <Hero eyebrow="About us" title={a.title} text={a.intro} />
      <section className="sx-sec"><div className="sx-wrap sx-about sx-about-two">
        <Reveal><Rich text={a.body} /></Reveal>
        <Reveal delay={0.15}>{s.hasAbout ? /* eslint-disable-next-line @next/next/no-img-element */ <img className="sx-about-img" src={`/api/v1/public/image/about?v=${s.v}`} alt="" loading="lazy" /> : <AboutArt />}</Reveal>
      </div></section>
      {(a.mission || a.vision) && <section className="sx-sec sx-alt"><Stagger className="sx-wrap sx-grid sx-two-col">{a.mission && <StaggerItem><article className="sx-card"><h3>Our mission</h3><p>{a.mission}</p></article></StaggerItem>}{a.vision && <StaggerItem><article className="sx-card"><h3>Our vision</h3><p>{a.vision}</p></article></StaggerItem>}</Stagger></section>}
      {a.values.length > 0 && <section className="sx-sec"><div className="sx-wrap"><div className="sx-head"><SplitHeading text="What we stand for" /></div><Stagger className="sx-grid">{a.values.map((v) => <StaggerItem key={v.title}><article className="sx-card sx-why"><span className="sx-check" aria-hidden="true">✓</span><h3>{v.title}</h3><p>{v.text}</p></article></StaggerItem>)}</Stagger></div></section>}
      <CtaBand s={s} />
    </>
  );
}
