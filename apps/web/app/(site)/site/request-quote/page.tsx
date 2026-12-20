import type { Metadata } from "next";
import { need, Hero } from "@/src/site/parts";
import EnquiryForm from "@/src/site/enquiry-form";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "Request a quote" };
export default async function Quote() {
  const s = await need();
  return (
    <>
      <Hero eyebrow="Request a quote" title="Send us your material list or BOQ" text={s.content.cta.text} />
      <section className="sx-sec"><Reveal className="sx-wrap sx-narrow"><EnquiryForm kind="quote" /></Reveal></section>
    </>
  );
}
