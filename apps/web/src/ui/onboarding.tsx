"use client";
import { useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { Row, useCan, useLoad, useMe } from "./lib";

/** What a new company still has to do, in order. Disappears once everything is done. */
export function Onboarding() {
  const can = useCan();
  const me = useMe();
  const key = `chetak:setup-hidden:${me.user.id}`;
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } });
  const show = !hidden && can("company:write");
  const company = useLoad<Row>(show ? "company" : null);
  const count = (path: string, ok: boolean) => (show && ok ? path : null);
  const warehouses = useLoad<Row>(count("warehouses?limit=1", can("stock:write")));
  const items = useLoad<Row>(count("items?limit=1", can("stock:write")));
  const moves = useLoad<Row>(count("stock/moves?limit=1", can("stock:write")));
  const customers = useLoad<Row>(count("customers?limit=1", can("crm:write")));
  const quotations = useLoad<Row>(count("quotations?limit=1", can("sales:write")));
  const users = useLoad<Row>(count("users?limit=1", can("users:write")));
  const has = (r: { data: Row | null }) => (r.data ? r.data.total > 0 : null);
  const c = company.data;
  const steps: [string, string, string, boolean | null][] = [
    ["Complete company profile", "Address, GSTIN and bank details print on every document", "/company", c ? !!(c.address && c.gstin && c.bankAccountNumber) : null],
    ["Add your logo", "Shown at the top of quotations and invoices", "/company", c ? !!c.hasLogo : null],
    ["Add a warehouse", "Where your stock is kept", "/warehouses", has(warehouses)],
    ["Add your products", "Name, HSN code, rate and GST", "/items", has(items)],
    ["Enter opening stock", "New transaction → Stock in", "/transactions", has(moves)],
    ["Add a customer", "Type the GSTIN to fill the details", "/customers", has(customers)],
    ["Create your first quotation", "Then convert it to proforma and invoice", "/quotations/new", has(quotations)],
    ["Invite your team", "Give each person their own sign-in and role", "/users", users.data ? users.data.total > 1 : null],
  ];
  const done = steps.filter((s) => s[3]).length;
  if (!show || !c || steps.some((s) => s[3] === null) || done === steps.length) return null;
  const next = steps.findIndex((s) => !s[3]);
  return (
    <section className="profile-card setup" aria-label="Getting started">
      <div className="setup-head"><div><div className="section-title">Getting started</div><div className="contact-role">{done} of {steps.length} done</div></div>
        <button type="button" className="round-btn" aria-label="Hide getting started" onClick={() => { setHidden(true); try { localStorage.setItem(key, "1"); } catch {} }}><X size={16} /></button></div>
      <div className="pay-progress"><div className="pay-progress-fill" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
      <ol>{steps.map(([title, text, href, ok], i) => (
        <li key={title} className={ok ? "done" : i === next ? "next" : ""}><Link href={href}><i>{ok ? <Check size={14} /> : i + 1}</i><span><b>{title}</b><small>{text}</small></span><ChevronRight size={16} /></Link></li>
      ))}</ol>
    </section>
  );
}
