import { PDFDocument, rgb, PDFFont, PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { inr } from "./money";
import type { Doc } from "./api";

const font = (f: string) => readFileSync(path.join(process.cwd(), "assets", f));
const ink = rgb(0.13, 0.12, 0.1), soft = rgb(0.42, 0.39, 0.35), accent = rgb(0.76, 0.34, 0.12), line = rgb(0.88, 0.85, 0.79);
export const TITLES: Record<string, string> = { quotation: "QUOTATION", proforma: "PROFORMA INVOICE", invoice: "TAX INVOICE", purchase: "PURCHASE ORDER" };

function wrap(text: string, f: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let cur = "";
    for (let word of para.split(/\s+/)) {
      while (f.widthOfTextAtSize(word, size) > width) {
        let n = word.length;
        while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > width) n--;
        if (cur) { out.push(cur); cur = ""; }
        out.push(word.slice(0, n)); word = word.slice(n);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > width) { out.push(cur); cur = word; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

export async function buildPdf(doc: Doc, company: Doc, party: Doc, logo: { data: Buffer; type: string } | null) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const reg = await pdf.embedFont(font("DejaVuSans.ttf"), { subset: true });
  const bold = await pdf.embedFont(font("DejaVuSans-Bold.ttf"), { subset: true });
  let page: PDFPage = pdf.addPage([595, 842]);
  let y = 795;
  const put = (t: string, x: number, size = 9, f = reg, color = ink) => page.drawText(t, { x, y, size, font: f, color });
  const right = (t: string, x: number, size = 9, f = reg, color = ink) => put(t, x - f.widthOfTextAtSize(t, size), size, f, color);
  const rule = (color = line, h = 0.7) => page.drawRectangle({ x: 45, y, width: 505, height: h, color });
  const room = (need: number) => { if (y - need < 50) { page = pdf.addPage([595, 842]); y = 795; } };
  const block = (t: string, size: number, width: number, color = ink, f = reg) => {
    for (const l of wrap(t, f, size, width)) { room(size + 4); put(l, 45, size, f, color); y -= size + 4; }
  };

  if (logo) {
    const img = logo.type === "image/png" ? await pdf.embedPng(logo.data) : await pdf.embedJpg(logo.data);
    const s = img.scaleToFit(120, 45);
    page.drawImage(img, { x: 550 - s.width, y: y - s.height + 14, width: s.width, height: s.height });
  }
  block(company.name, 14, 360, ink, bold);
  block([company.address, company.gstin && `GSTIN ${company.gstin}`, [company.phone, company.email].filter(Boolean).join(" · ")].filter(Boolean).join("\n"), 8.5, 360, soft);
  y -= 4; rule(accent, 2); y -= 26;
  put(TITLES[doc.type], 45, 16, bold); y -= 16;
  put(`${doc.number ?? "DRAFT"} · ${doc.date}`, 45, 9, reg, soft); y -= 13;
  const extra = [doc.validUntil && `Valid until: ${doc.validUntil}`, doc.dueDate && `Due: ${doc.dueDate}`, doc.expectedDate && `Expected delivery: ${doc.expectedDate}`, doc.sourceNumber && `From ${doc.sourceNumber}`, doc.status === "cancelled" && "CANCELLED"].filter(Boolean).join(" · ");
  if (extra) { put(extra, 45, 9, reg, doc.status === "cancelled" ? accent : soft); y -= 13; }
  y -= 12;
  put(doc.type === "purchase" ? "VENDOR" : doc.type === "quotation" ? "QUOTATION FOR" : "BILL TO", 45, 7.5, reg, soft); y -= 14;
  block(party.name, 11, 450, ink, bold);
  block([party.address, party.city, party.gstin && `GSTIN: ${party.gstin}`, `Place of supply: state ${doc.placeOfSupply}`].filter(Boolean).join("\n"), 8.5, 450, soft);
  y -= 12;

  const cols = [[245, "HSN"], [300, "QTY"], [370, "RATE"], [415, "DISC%"], [455, "TAX%"], [550, "AMOUNT"]] as const;
  const header = () => { put("DESCRIPTION", 45, 7.5, reg, soft); for (const [x, h] of cols) right(h, x, 7.5, reg, soft); y -= 7; rule(); y -= 15; };
  header();
  for (const l of doc.lines) {
    const desc = wrap(l.description, reg, 9, 160);
    if (y - desc.length * 12 < 60) { page = pdf.addPage([595, 842]); y = 795; header(); }
    right(l.hsn || "-", 245, 8.5); right(`${l.qtyMilli / 1000} ${l.unit}`, 300, 8.5); right(inr(l.ratePaise), 370, 8.5); right(`${l.discountBp / 100}`, 415, 8.5); right(`${l.taxBp / 100}`, 455, 8.5); right(inr(l.amountPaise), 550, 8.5);
    for (const d of desc) { put(d, 45); y -= 12; }
    y -= 1; rule(); y -= 14;
  }

  room(120);
  const totals: [string, number][] = [["Subtotal", doc.subtotalPaise]];
  if (doc.igstPaise) totals.push(["IGST", doc.igstPaise]); else totals.push(["CGST", doc.cgstPaise], ["SGST", doc.sgstPaise]);
  for (const [k, v] of totals) { put(k, 360, 9, reg, soft); right(inr(v), 550); y -= 15; }
  page.drawRectangle({ x: 360, y: y + 6, width: 190, height: 0.8, color: line }); y -= 10;
  put("Total", 360, 12, bold); right(inr(doc.totalPaise), 550, 12, bold, accent); y -= 34;
  if (doc.terms) { room(40); put("TERMS", 45, 7.5, reg, soft); y -= 13; block(doc.terms, 8.5, 500, soft); }
  return Buffer.from(await pdf.save());
}
