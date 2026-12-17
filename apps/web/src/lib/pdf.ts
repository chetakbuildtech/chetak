import { PDFDocument, rgb, PDFFont, PDFPage, PDFImage, RGB } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { STATES } from "./states";
import type { Doc } from "./api";

const font = (f: string) => readFileSync(path.join(process.cwd(), "assets", f));
const W = 595, H = 842, L = 26, R = 569;
const ink = rgb(0.1, 0.09, 0.14), rust = rgb(0.66, 0.22, 0.13), blue = rgb(0.18, 0.37, 0.64);
const blush = rgb(0.977, 0.941, 0.929), stripe = rgb(0.918, 0.933, 0.969), grey = rgb(0.25, 0.25, 0.3);

export const TITLES: Record<string, string> = { quotation: "Quotation", proforma: "Pro Forma Invoice", invoice: "Tax Invoice", purchase: "Purchase Order" };
const META: Record<string, [string, string, string]> = {
  quotation: ["Quotation Date", "Expiration", "validUntil"],
  proforma: ["Issued Date", "Expiration", "validUntil"],
  invoice: ["Invoice Date", "Due Date", "dueDate"],
  purchase: ["Order Date", "Expected Delivery", "expectedDate"],
};

const amount = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupees = (paise: number) => `₹ ${amount(paise)}`;
const quantity = (milli: number) => (milli / 1000).toFixed(milli % 10 ? 3 : 2);
const dmy = (d?: string) => (d ? d.split("-").reverse().join("/") : "—");

function wrap(text: string, f: PDFFont, size: number, width: number, firstWidth = width) {
  const out: string[] = [];
  const max = () => (out.length ? width : firstWidth);
  for (const para of text.split("\n")) {
    let cur = "";
    for (let word of para.split(/\s+/)) {
      while (f.widthOfTextAtSize(word, size) > max()) {
        let n = word.length;
        while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > max()) n--;
        if (cur) { out.push(cur); cur = ""; }
        out.push(word.slice(0, n)); word = word.slice(n);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (cur && f.widthOfTextAtSize(next, size) > max()) { out.push(cur); cur = word; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

/** Name, street lines, city, state and country, the way they are printed on a document. */
function addressLines(p: Doc, address?: string) {
  const [state, short] = STATES[p.stateCode] ?? [];
  const lines = String(address ?? p.address ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (p.city && !lines.some((l) => l.toLowerCase().includes(String(p.city).toLowerCase()))) lines.push(p.city);
  if (state) lines.push(`${state} ${short}`);
  return [p.name, ...lines, "India"];
}

export type Picture = { data: Buffer; type: string } | null;

export async function buildPdf(doc: Doc, company: Doc, party: Doc, logo: Picture, footer: Picture = null) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const reg = await pdf.embedFont(font("Lato-Regular.woff"), { subset: true });
  const bold = await pdf.embedFont(font("Lato-Bold.woff"), { subset: true });
  // a fresh copy: pdf-lib reads a JPEG from the start of the underlying memory, and a small Buffer often sits part-way into a shared pool
  const embed = async (p: Picture): Promise<PDFImage | null> => (!p ? null : p.type === "image/png" ? pdf.embedPng(new Uint8Array(p.data)) : pdf.embedJpg(new Uint8Array(p.data)));
  const [logoImg, footerImg] = [await embed(logo), await embed(footer)];

  let page!: PDFPage;
  let y = 0; // distance from the top of the page
  const text = (t: string, x: number, top: number, size = 9.5, f = reg, color: RGB = ink) => page.drawText(t, { x, y: H - top, size, font: f, color });
  const right = (t: string, x: number, top: number, size = 9.5, f = reg, color: RGB = ink) => text(t, x - f.widthOfTextAtSize(t, size), top, size, f, color);
  const box = (x: number, top: number, width: number, height: number, color: RGB) => page.drawRectangle({ x, y: H - top - height, width, height, color });

  const title = `${TITLES[doc.type]} # ${doc.number ?? "DRAFT"}`;
  function newPage() {
    page = pdf.addPage([W, H]);
    box(0, 0, W, 140, blush);
    // the white tab that holds the document title, as wide as the title needs
    let size = 21;
    while (size > 13 && reg.widthOfTextAtSize(title, size) > 330) size--;
    const tab = Math.min(341, R - reg.widthOfTextAtSize(title, size) - 24);
    page.drawSvgPath(`M ${tab} 140 L ${tab + 33} 112 Q ${tab + 36} 110 ${tab + 41} 110 L 595 110 L 595 140 Z`, { x: 0, y: H, color: rgb(1, 1, 1) });
    if (logoImg) {
      const s = logoImg.scaleToFit(130, 78);
      page.drawImage(logoImg, { x: L, y: H - 30 - s.height, width: s.width, height: s.height });
    } else {
      wrap(company.name, bold, 17, 260).slice(0, 2).forEach((l, i) => text(l, L, 58 + i * 20, 17, bold, rust));
    }
    if (company.tagline) text(company.tagline, L, 124, 9.5, bold, rust);
    const head = [...String(company.address ?? "").split("\n"), company.msme && `MSME: ${company.msme}`, company.gstin && `GSTIN: ${company.gstin}`]
      .filter(Boolean).flatMap((l) => wrap(l as string, reg, 9.5, 270)).slice(0, 6);
    head.forEach((l, i) => right(l, R, 36 + i * 15.3));
    right(title, R, 134, size, reg, rust);
    if (doc.status === "cancelled") right("CANCELLED", R, 156, 11, bold, rust);
    y = 168;
  }
  const BOTTOM = H - 108; // room for the footer
  const room = (need: number, again?: () => void) => { if (y + need > BOTTOM) { newPage(); again?.(); } };

  newPage();
  const billTo = [...addressLines(party), ...(party.phone ? [`Phone: ${party.phone}`] : [])];
  const shipTo = addressLines(party, doc.shippingAddress || party.shippingAddress || party.address);
  const column = (lines: string[], x: number, start: number) => {
    let top = start;
    for (const line of lines) for (const l of wrap(line, reg, 9.5, 235)) { text(l, x, top); top += 13.4; }
    return top;
  };
  text(doc.type === "purchase" ? "Vendor" : "Invoicing Address", L, y, 9.5, bold);
  const leftEnd = column(billTo, L, y + 15);
  const rightEnd = column([...addressLines(party), ...(party.gstin ? [`GSTIN: ${party.gstin}`] : [])], 343, y);
  y = leftEnd + 10;
  if (doc.type !== "purchase") {
    text("Shipping Address", L, y, 9.5, bold);
    y = column(shipTo, L, y + 15);
  }
  y = Math.max(y, rightEnd) + 20;

  const [dateLabel, secondLabel, secondField] = META[doc.type];
  const meta: [string, string][] = [[dateLabel, dmy(doc.date)], [secondLabel, dmy(doc[secondField])], ["Contact", doc.contact || company.contactName || "—"]];
  if (doc.type === "invoice") meta.push(["Place of Supply", STATES[doc.placeOfSupply] ? `${STATES[doc.placeOfSupply][0]} (${doc.placeOfSupply})` : doc.placeOfSupply]);
  const step = (R - L) / meta.length;
  room(40);
  meta.forEach(([k, v], i) => { text(k, L + i * step, y, 9.5, bold, blue); text(wrap(v, reg, 9.5, step - 8)[0], L + i * step, y + 16); });
  y += 48;

  // Tax invoices must show HSN; a discount column appears only when one is used.
  const hsn = doc.type === "invoice";
  const disc = doc.lines.some((l: Doc) => l.discountBp);
  const cols: { head: string; x: number; value: (l: Doc) => string }[] = [];
  let x = R - 5;
  const add = (head: string, width: number, value: (l: Doc) => string) => { cols.unshift({ head, x, value }); x -= width; };
  add("Amount", 70, (l) => rupees(l.taxablePaise));
  add("Taxes", 55, (l) => `${doc.igstPaise ? "IGST" : "GST"} ${l.taxBp / 100}%`);
  if (disc) add("Disc.", 34, (l) => `${l.discountBp / 100}%`);
  add("Unit Price", 58, (l) => amount(l.ratePaise));
  add("Quantity", 70, (l) => `${quantity(l.qtyMilli)} ${l.unit}`);
  if (hsn) add("HSN", 50, (l) => l.hsn || "—");
  const descWidth = x - (L + 6) - 4;
  const header = () => {
    text("Description", L + 6, y, 9.5, reg, blue);
    for (const c of cols) right(c.head, c.x, y, 9.5, reg, blue);
    box(L, y + 8, R - L, 0.8, blue);
    y += 9;
  };
  room(70);
  header();
  doc.lines.forEach((l: Doc, i: number) => {
    const desc = wrap(l.description, reg, 9.5, descWidth);
    const height = desc.length * 14 + 12;
    room(height, header);
    if (i % 2 === 0) box(L, y, R - L, height, stripe);
    desc.forEach((d, n) => text(d, L + 6, y + 17 + n * 14));
    for (const c of cols) right(c.value(l), c.x, y + 17);
    y += height;
  });
  box(L, y, R - L, 0.8, blue);

  const totals: [string, number][] = [["Untaxed Amount", doc.subtotalPaise]];
  if (doc.igstPaise) totals.push(["IGST", doc.igstPaise]); else totals.push(["SGST/UTGST", doc.sgstPaise], ["CGST", doc.cgstPaise]);
  totals.push(["Total", doc.totalPaise]);
  room(totals.length * 26 + 10);
  totals.forEach(([k, v], i) => {
    const last = i === totals.length - 1, f = last ? bold : reg;
    if (i % 2 === 0 && !last) box(422, y + 1, R - 422, 26, stripe);
    text(k, 428, y + 18, 9.5, f);
    right(rupees(v), R - 5, y + 18, 9.5, f);
    y += 26;
  });
  box(422, y + 2, R - 422, 0.7, grey);

  // Terms, bank details and sign-off start on their own page.
  const sales = doc.type !== "purchase";
  const terms = String(doc.terms ?? "").split("\n").map((t) => t.replace(/^\s*[•\-*]\s*/, "").trim()).filter(Boolean);
  const bank = sales ? ([["Bank Name", company.bankName], ["Account Name", company.bankAccountName], ["Account Number", company.bankAccountNumber], ["IFSC Code", company.bankIfsc]] as const).filter(([, v]) => v) : [];
  if (terms.length || bank.length) {
    newPage();
    const line = (t: string, f = reg, size = 9.5, gap = 15.5) => { room(gap); text(t, L, y + 9, size, f); y += gap; };
    if (terms.length) {
      line("Terms & conditions", bold, 15, 34);
      for (const t of terms) {
        const m = t.match(/^([^:]{1,30}:)\s*(.*)$/);
        const label = m ? `${m[1]} ` : "", lead = bold.widthOfTextAtSize(label, 9.5);
        const rows = wrap(m ? m[2] : t, reg, 9.5, R - 42, R - 42 - lead);
        room(rows.length * 15.5);
        page.drawCircle({ x: 32, y: H - y - 6, size: 1.8, color: ink });
        if (label) text(label, 42, y + 9, 9.5, bold);
        rows.forEach((r, i) => { text(r, 42 + (i ? 0 : lead), y + 9); y += 15.5; });
      }
      y += 26;
    }
    if (bank.length) {
      room(bank.length * 15.5 + 30);
      line("Bank Details:", bold);
      for (const [k, v] of bank) line(`${k}: ${v}`);
      y += 24;
    }
    if (sales) {
      const closing = String(company.closing || "We hope you will find above in order.\nWe now look forward to working with you.\nAssuring you of best services and prompt action always.");
      for (const c of closing.split("\n").filter(Boolean)) { for (const l of wrap(c, reg, 9.5, R - L)) line(l); y += 12; }
      room(100);
      y += 18;
      line("With best regards,", reg, 9.5, 30);
      line([company.signatory || company.name, company.city].filter(Boolean).join(", "), bold, 9.5, 28);
      for (const [k, v] of [["Mobile:", company.phone], ["Email:", company.email]]) {
        if (!v) continue;
        room(26); text(k, L, y + 9, 9.5, bold); text(v, L + bold.widthOfTextAtSize(`${k} `, 9.5), y + 9); y += 26;
      }
    }
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    box(L, H - 90, R - L, 0.7, ink);
    if (footerImg) {
      const s = footerImg.scaleToFit(480, 52);
      page.drawImage(footerImg, { x: L + 8, y: 28, width: s.width, height: s.height });
    }
    right(`Page ${i + 1} / ${pages.length}`, R, H - 40, 9, reg, grey);
  });
  return Buffer.from(await pdf.save());
}
