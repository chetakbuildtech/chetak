import type { Metadata } from "next";
import { need, Hero } from "@/src/site/parts";
import EnquiryForm from "@/src/site/enquiry-form";
import { Reveal, Stagger, StaggerItem, SplitHeading, Magnetic } from "@/src/site/motion";
export const metadata: Metadata = { title: "Contact" };
export default async function Contact() {
  const s = await need(); const b = s.content.brand;
  return (
    <>
      <Hero eyebrow="Contact" title="Talk to us" text="Tell us what you are building and we will help you find the right material." />
      <section className="sx-sec"><div className="sx-wrap sx-contact">
        <Reveal className="sx-info">
          <h2>{s.tenant.name}</h2>
          {b.address && <p className="sx-pre">{b.address}</p>}
          {b.phone && <p><b>Phone</b><br /><a href={`tel:${b.phone.replace(/[^\d+]/g, "")}`}>{b.phone}</a>{b.phone2 && <> · <a href={`tel:${b.phone2.replace(/[^\d+]/g, "")}`}>{b.phone2}</a></>}</p>}
          {b.email && <p><b>Email</b><br /><a href={`mailto:${b.email}`}>{b.email}</a></p>}
          {b.hours && <p><b>Hours</b><br />{b.hours}</p>}
          {b.whatsapp && <p><a className="sx-btn sx-btn-ghost" href={`https://wa.me/${b.whatsapp}`} rel="noopener noreferrer" target="_blank">Chat on WhatsApp</a></p>}
        </Reveal>
        <Reveal><EnquiryForm kind="contact" /></Reveal>
      </div></section>
    </>
  );
}
