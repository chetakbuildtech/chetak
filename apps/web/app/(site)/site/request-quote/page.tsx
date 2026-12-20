import type { Metadata } from "next";
import { need, Hero } from "@/src/site/parts";
import EnquiryForm from "@/src/site/enquiry-form";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "Request a quote" };
export default async function Quote({ searchParams }: { searchParams: Promise<{ product?: string; topic?: string }> }) {
  const s = await need();
  const q = await searchParams;
  const about = (q.product || q.topic || "").slice(0, 120);
  return (
    <>
      <Hero eyebrow="Request a quote" title="Send us your material list or BOQ" text={s.content.cta.text} />
      <section className="sx-sec"><Reveal className="sx-wrap sx-narrow"><EnquiryForm kind="quote" initial={about ? `${q.product ? "Product" : "Enquiry about"}: ${about}\nQuantity: \n` : ""} /></Reveal></section>
    </>
  );
}
