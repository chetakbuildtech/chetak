import { cache } from "react";
import { headers } from "next/headers";
import { mongo } from "./core";
import type { Doc } from "./api";

export interface Pair { title: string; text: string }
export interface SiteContent {
  published: boolean;
  brand: { color: string; color2: string; dark: string; tagline: string; since: string; phone: string; phone2: string; email: string; whatsapp: string; address: string; hours: string; facebook: string; instagram: string; linkedin: string; youtube: string };
  hero: { eyebrow: string; title: string; text: string; primaryLabel: string; secondaryLabel: string };
  stats: { value: string; label: string }[];
  solutions: Pair[]; why: Pair[]; sectors: Pair[]; clients: string[];
  about: { title: string; intro: string; body: string; mission: string; vision: string; values: Pair[] };
  cta: { title: string; text: string };
  seo: { title: string; description: string };
}

/** Original sample wording for a construction-materials supplier. Every line is editable from the admin. */
export function sampleContent(company: { name?: string; phone?: string; email?: string; address?: string }): SiteContent {
  const name = company.name || "Our company";
  return {
    published: false,
    brand: { color: "", color2: "", dark: "", tagline: "Construction chemicals and building materials", since: "", phone: company.phone ?? "", phone2: "", email: company.email ?? "", whatsapp: "", address: company.address ?? "", hours: "Mon to Sat, 9:30 am to 6:30 pm", facebook: "", instagram: "", linkedin: "", youtube: "" },
    hero: { eyebrow: "Construction chemicals and building materials", title: "Reliable materials for strong, lasting construction", text: `${name} supplies waterproofing, repair, flooring, grouting and sealing products from trusted manufacturers, with technical guidance and dependable dispatch for projects of every size.`, primaryLabel: "Request a quote", secondaryLabel: "Browse products" },
    stats: [{ value: "10+", label: "Years of experience" }, { value: "500+", label: "Projects supplied" }, { value: "12", label: "Brands stocked" }, { value: "Pan-Rajasthan", label: "Delivery coverage" }],
    solutions: [
      { title: "Foundation and structure", text: "Concrete admixtures, curing compounds, bonding agents and non-shrink grouts for sound structural work." },
      { title: "Waterproofing", text: "Roofs, basements, bathrooms and tanks protected with coatings, membranes and integral admixtures." },
      { title: "Repair and strengthening", text: "Polymer-modified mortars, epoxy systems and anchoring products to restore damaged concrete." },
      { title: "Industrial flooring", text: "Epoxy and polyurethane floor coatings and toppings built for traffic, chemicals and easy cleaning." },
      { title: "Finishing and sealing", text: "Tile adhesives, joint sealants and expansion joint materials for a clean, durable finish." },
    ],
    why: [
      { title: "Genuine products", text: "Material sourced through authorised channels, with batch details and test certificates on request." },
      { title: "Technical guidance", text: "Help choosing the right product and quantity for your surface, exposure and schedule." },
      { title: "Project-ready dispatch", text: "Bulk and staged deliveries to site, planned around your construction programme." },
      { title: "Clear paperwork", text: "GST invoices, proforma invoices and delivery records for every order." },
      { title: "One accountable partner", text: "A single point of contact from first enquiry to final delivery." },
    ],
    sectors: [
      { title: "Infrastructure", text: "Roads, bridges, water and public works." }, { title: "Industrial", text: "Plants, warehouses and process floors." },
      { title: "Healthcare", text: "Hospitals and laboratories needing hygienic surfaces." }, { title: "Transportation", text: "Stations, depots and logistics parks." },
      { title: "Energy", text: "Power and renewable energy installations." }, { title: "Institutional", text: "Schools, colleges and government buildings." },
      { title: "Residential and commercial", text: "Housing, offices and retail developments." },
    ],
    clients: [],
    about: {
      title: `About ${name}`,
      intro: `${name} is a supplier of construction chemicals and building materials, helping contractors, consultants and builders choose and receive the right product on time.`,
      body: "We work with established manufacturers and keep a ready range of the products projects ask for most.\n\nOur team can suggest a system for your surface and conditions, prepare a quotation from your material list, and arrange dispatch to your site.\n\nWhether you need a few bags or a full project supply, we aim to make buying simple and dependable.",
      mission: "To make good construction materials easy to specify, buy and receive.", vision: "To be the supplier professionals call first for construction chemicals.",
      values: [{ title: "Integrity", text: "Honest advice and fair pricing." }, { title: "Reliability", text: "We deliver what we promise, when we promise." }, { title: "Service", text: "Support that continues after the sale." }],
    },
    cta: { title: "Have a material list or BOQ?", text: "Send it to us and we will return a priced quotation, usually within one working day." },
    seo: { title: `${name} | Construction chemicals and building materials`, description: `${name} supplies waterproofing, repair, flooring, grouting and sealing products with technical support and project dispatch.` },
  };
}

export const SAMPLE_BRANDS = [
  { name: "Fosroc", summary: "Concrete admixtures, grouts, waterproofing and repair systems." },
  { name: "Sika", summary: "Waterproofing, sealing, bonding, flooring and concrete products." },
  { name: "Master Builders Solutions", summary: "Admixtures, grouts, repair and floor systems for construction." },
  { name: "STP", summary: "Waterproofing, tile fixing, grouts and repair mortars." },
  { name: "MYK Arment", summary: "Tile adhesives, grouts and construction chemicals." },
];
export const SAMPLE_PRODUCTS = [
  { name: "Integral waterproofing admixture", category: "Waterproofing", summary: "Liquid additive that reduces water penetration through concrete and mortar.", description: "Added to the mix at batching to make concrete and plaster denser and less permeable. Suitable for basements, tanks, terraces and wet areas.\n\nFollow the manufacturer's data sheet for the dosage and mixing steps.", uses: "Basement slabs and walls\nWater tanks\nTerraces and roofs\nBathroom floor screeds", packSizes: "5 L, 20 L, 200 L" },
  { name: "Cementitious waterproof coating", category: "Waterproofing", summary: "Two-component brush-applied coating for walls, tanks and wet areas.", description: "Mixed from a powder and a liquid polymer, then applied in coats over a clean, damp surface. Forms a flexible, bonded waterproof layer.", uses: "Bathrooms and balconies\nWater tanks\nRetaining walls", packSizes: "10 kg, 20 kg, 30 kg kits" },
  { name: "Polyurethane waterproofing membrane", category: "Waterproofing", summary: "Liquid-applied elastic membrane for roofs and exposed surfaces.", description: "Cures into a seamless, stretchable layer that follows small movements in the substrate. Often finished with a protective screed or tile.", uses: "Flat roofs\nPlanters\nPodium decks", packSizes: "5 kg, 20 kg" },
  { name: "Polymer-modified repair mortar", category: "Repair and strengthening", summary: "Ready-mixed mortar for patching spalled and honeycombed concrete.", description: "Cement-based, polymer-enhanced mortar with good adhesion and low shrinkage. Applied by trowel over a prepared surface.", uses: "Beam and column repairs\nBalcony edges\nHoneycomb filling", packSizes: "5 kg, 25 kg bags" },
  { name: "Epoxy bonding agent", category: "Repair and strengthening", summary: "Two-part epoxy that bonds fresh concrete or mortar to old concrete.", description: "Applied to the prepared old surface before the new material is placed. Improves bond strength across the joint.", uses: "Bonding new to old concrete\nStructural repair joints", packSizes: "1 kg, 5 kg, 20 kg kits" },
  { name: "Non-shrink cementitious grout", category: "Grouting", summary: "Flowable grout for machine bases, anchor bolts and column base plates.", description: "Mixed with water to a flowable consistency and poured into the gap. Expands slightly while setting, so the gap stays filled.", uses: "Machine foundations\nBase plates\nAnchor bolts", packSizes: "25 kg bag" },
  { name: "Epoxy self-levelling floor coating", category: "Flooring", summary: "Smooth, seamless, easy-to-clean floor finish for industrial and commercial areas.", description: "Applied over a primed concrete slab in a thin layer that levels itself. Available in a range of colours.", uses: "Factories and warehouses\nParking areas\nLaboratories", packSizes: "10 kg, 20 kg kits" },
  { name: "Polyurethane floor topping", category: "Flooring", summary: "Tough, slightly flexible topping for areas with heavy traffic and washdowns.", description: "Resists abrasion, impact and many chemicals. Suited to food, beverage and process areas.", uses: "Food plants\nCold rooms\nWash bays", packSizes: "20 kg kits" },
  { name: "Polyurethane joint sealant", category: "Sealants", summary: "One-part elastic sealant for movement joints and cracks.", description: "Gunned into a clean, dry joint. Cures to a durable rubber-like seal that accepts movement.", uses: "Expansion joints\nFaçade joints\nPrecast panel joints", packSizes: "300 ml cartridge, 600 ml sausage" },
  { name: "Expansion joint filler board", category: "Sealants", summary: "Compressible board that forms and fills expansion joints in slabs.", description: "Placed between slab sections before casting, then sealed at the surface with a joint sealant.", uses: "Floor slabs\nPavements\nRetaining walls", packSizes: "Sheets, various thickness" },
  { name: "Polymer tile adhesive", category: "Tile fixing", summary: "Cement-based adhesive for fixing ceramic, vitrified and stone tiles.", description: "Mixed with water and applied with a notched trowel. Stronger and more flexible than plain cement mortar.", uses: "Floor and wall tiles\nLarge-format tiles\nRenovation over old tiles", packSizes: "20 kg, 25 kg bags" },
];
export const SAMPLE_GUIDES = [
  { title: "How to choose a waterproofing system", category: "Buying guide", summary: "A short guide to matching the waterproofing product to the surface, exposure and budget.", body: "## Start with where the water comes from\nWater can press from outside (basements, retaining walls), sit on top (roofs, tanks) or splash and soak (bathrooms, balconies). Each needs a different approach.\n\n## Match the product to the place\n- Roofs and terraces: elastic membranes or cementitious coatings with a protective screed.\n- Basements and tanks: crystalline or cementitious systems, plus an integral admixture in new concrete.\n- Bathrooms and balconies: flexible cementitious coating under the tiles.\n\n## Prepare the surface\nMost failures start with poor preparation. Clean the surface, repair cracks and make sure it is sound before applying anything.\n\n## Ask us\nSend the area, surface and exposure, and we will suggest a system and quantity." },
  { title: "Choosing epoxy and PU flooring", category: "Buying guide", summary: "What to consider before specifying a resin floor for a factory, warehouse or lab.", body: "## Think about the traffic\nForklifts, trolleys and foot traffic wear a floor differently. Heavier traffic needs a thicker, tougher system.\n\n## Think about the chemicals and cleaning\n- Epoxy suits dry industrial areas and clean, seamless finishes.\n- Polyurethane handles washdowns, temperature changes and many chemicals.\n\n## Check the slab first\nThe concrete should be sound, dry and properly profiled. Moisture or a weak surface is the most common reason a floor lifts.\n\n## Plan the work\nResin floors need dry weather, time between coats and a clear area. Allow for this in your schedule." },
  { title: "Repair mortar selection checklist", category: "Technical note", summary: "Questions to answer before ordering a repair mortar for damaged concrete.", body: "## Before you order\n- How deep is the damage, and is reinforcement exposed?\n- Is the repair vertical, overhead or horizontal?\n- Does it need to carry load?\n- How soon must it be back in service?\n\n## Typical steps\n- Cut back to sound concrete.\n- Clean and treat exposed steel.\n- Apply a bonding coat where the data sheet calls for it.\n- Place the mortar in layers and cure it.\n\nAlways follow the manufacturer's data sheet." },
  { title: "Waterproofing product list", category: "Product list", summary: "A quick list of the waterproofing materials we usually supply.", body: "## Admixtures\n- Integral waterproofing admixture\n- Plasticiser for dense concrete\n\n## Coatings and membranes\n- Cementitious waterproof coating\n- Polyurethane waterproofing membrane\n- Bituminous coatings\n\n## Accessories\n- Joint sealants\n- Waterstops and expansion joint filler\n\nAsk for the current brands and pack sizes." },
];
export const SAMPLE_PAGES = [{ title: "Delivery and dispatch", body: "## How we deliver\nWe dispatch from our warehouse by truck or tempo, depending on quantity and distance.\n\n- Standard orders are dispatched within a working day of confirmation, subject to stock.\n- Project orders can be delivered in stages to match your programme.\n- You receive a GST invoice and delivery record with every dispatch.\n\n## Before you order\nTell us the delivery address, the contact person at site and the unloading arrangements.", showInNav: false }];

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 70) || "item";

export interface Tenant extends Doc { name: string; gstin?: string; phone?: string; email?: string; address?: string; city?: string; logo?: { path: string; type: string } }

/** The company shown on the public website: SITE_TENANT_ID if set, otherwise the first company with a published site. */
export async function siteTenant(): Promise<Tenant | null> {
  const { db } = await mongo();
  const want = process.env.SITE_TENANT_ID;
  const sites = db.collection<Doc>("sites");
  const s = await sites.findOne(want ? { _id: want as never, "content.published": true } : { "content.published": true }, { sort: { _id: 1 } });
  if (!s) return null;
  return db.collection<Tenant>("tenants").findOne({ _id: s._id, status: "active" });
}

export const loadSite = cache(async () => {
  const tenant = await siteTenant();
  if (!tenant) return null;
  const { db } = await mongo();
  const saved = await db.collection<Doc>("sites").findOne({ _id: tenant._id as never });
  const base = sampleContent({ name: tenant.name, phone: tenant.phone, email: tenant.email, address: tenant.address });
  // saved values win; anything missing falls back to the sample so a page never renders half empty
  const content = { ...base, ...(saved?.content ?? {}) } as SiteContent;
  const pages = await db.collection<Doc>("webpages").find({ tenantId: tenant._id, published: true, showInNav: true }).sort({ order: 1, title: 1 }).project({ title: 1, slug: 1 }).toArray();
  return { tenant, content, nav: pages.map((p) => ({ title: p.title as string, slug: p.slug as string })), hasLogo: !!tenant.logo, hasHero: !!saved?.images?.hero, hasAbout: !!saved?.images?.about, v: String(saved?.updatedAt?.getTime?.() ?? 0) };
});

/** Where site links point: /site normally, or the domain root when the request came in on a website domain. */
export async function siteBase() { return (await headers()).get("x-site-base") ?? "/site"; }

export async function pub(collection: string, tenantId: string, extra: Record<string, unknown> = {}) {
  const { db } = await mongo();
  return db.collection<Doc>(collection).find({ tenantId, published: true, ...extra }).sort({ order: 1, name: 1, title: 1 });
}
