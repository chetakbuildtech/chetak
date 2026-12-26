"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "./feedback";
import { api, Row, useLoad, useCan, useMe, inr, day, label, today, Stamp } from "./lib";
import { PageHead, Field, FormModal, List, Err, Loading, Input, fieldErrors, useAction, remove, STATE_OPTIONS } from "./components";

export const KINDS: Record<string, { title: string; one: string; write: string; party: string; partyLabel: string; extra: [string, string] | null; statuses: string[] }> = {
  quotations: { title: "Quotations", one: "quotation", write: "sales:write", party: "customers", partyLabel: "Customer", extra: ["validUntil", "Valid until"], statuses: ["draft", "sent", "accepted", "rejected", "expired"] },
  proformas: { title: "Proforma invoices", one: "proforma invoice", write: "sales:write", party: "customers", partyLabel: "Customer", extra: ["validUntil", "Valid until"], statuses: ["draft", "sent", "accepted", "rejected"] },
  invoices: { title: "Invoices", one: "invoice", write: "sales:write", party: "customers", partyLabel: "Customer", extra: ["dueDate", "Due date"], statuses: ["draft", "issued", "partial", "paid", "overdue", "cancelled"] },
  "purchase-orders": { title: "Purchase orders", one: "purchase order", write: "purchase:write", party: "vendors", partyLabel: "Vendor", extra: ["expectedDate", "Expected delivery"], statuses: ["draft", "sent", "partial", "received", "cancelled"] },
};

export function DocList({ slug }: { slug: string }) {
  const k = KINDS[slug];
  const can = useCan();
  const router = useRouter();
  return (
    <>
      <PageHead title={k.title}>{can(k.write) && <Link className="btn-accent-sm" href={`/${slug}/new`}>+ New {k.one}</Link>}</PageHead>
      <List path={slug} dates="Date" search={`Search by number or ${k.partyLabel.toLowerCase()}`} filters={[{ name: "status", label: "Status", options: k.statuses.map((s) => [s, label(s)]) }]}
        emptyText={`No ${k.title.toLowerCase()} yet.`} onRow={(r) => router.push(`/${slug}/${r._id}`)}
        columns={[
          { head: "Number", sort: "number", cell: (r) => <span className="item-sku">{r.number ?? "Draft"}</span> },
          { head: k.partyLabel, sort: "partyName", cell: (r) => r.partyName },
          { head: "Date", sort: "date", cell: (r) => day(r.date) },
          ...(k.extra ? [{ head: k.extra[1], cell: (r: Row) => day(r[k.extra![0]]) }] : []),
          { head: "Amount", sort: "totalPaise", cell: (r) => <span className="qty">{inr(r.totalPaise)}</span> },
          ...(slug === "invoices" ? [{ head: "Paid", cell: (r: Row) => <span className="qty">{inr(r.paidPaise)}</span> }] : []),
          { head: "Status", cell: (r) => <Stamp s={r.displayStatus} /> },
          ...(slug === "invoices" ? [{ head: "Tally", cell: (r: Row) => <Stamp s={r.tallyStatus} /> }] : []),
        ]} />
    </>
  );
}

const in30Days = (date: string) => new Date(Date.parse(date) + 30 * 864e5).toISOString().slice(0, 10);
const blankLine = () => ({ description: "", hsn: "", itemId: "", unit: "", qty: "1", rate: "", discount: "0", tax: "18" });

/** Preview only. The server recalculates and is the figure that is saved. */
function preview(l: Row) {
  const taxable = Math.round((Number(l.qty) || 0) * (Number(l.rate) || 0) * (100 - (Number(l.discount) || 0)));
  const tax = Math.round((taxable * (Number(l.tax) || 0)) / 100);
  return { taxable, tax, amount: taxable + tax };
}

function Builder({ slug, doc, onClose }: { slug: string; doc?: Row; onClose?: () => void }) {
  const k = KINDS[slug];
  const router = useRouter();
  const me = useMe();
  const query = useSearchParams();
  const items = useLoad<{ items: Row[] }>("items?limit=100&sort=name");
  const company = useLoad<Row>("company");
  const [head, setHead] = useState<Row>(() => ({ partyId: doc?.partyId ?? query.get("party") ?? "", dealId: doc?.dealId ?? query.get("deal") ?? "", date: doc?.date ?? today(), validUntil: doc?.validUntil ?? "", dueDate: doc?.dueDate ?? "", expectedDate: doc?.expectedDate ?? "", placeOfSupply: doc?.placeOfSupply ?? "", terms: doc?.terms ?? "", shippingAddress: doc?.shippingAddress ?? "", contact: doc?.contact ?? "" }));
  const [lines, setLines] = useState<Row[]>(() => doc ? doc.lines.map((l: Row) => ({ description: l.description, hsn: l.hsn ?? "", itemId: l.itemId ?? "", unit: l.unit, qty: String(l.qtyMilli / 1000), rate: String(l.ratePaise / 100), discount: String(l.discountBp / 100), tax: String(l.taxBp / 100) })) : [blankLine()]);
  const party = useLoad<Row>(head.partyId ? `${k.party}/${head.partyId}` : null);
  const partyState = party.data?._id === head.partyId ? party.data?.stateCode : undefined;
  // the supply state follows the chosen customer, and stays editable for deliveries elsewhere
  const [posTouched, setPosTouched] = useState(!!doc?.placeOfSupply);
  useEffect(() => { if (!posTouched && partyState && slug !== "purchase-orders") setHead((h) => (h.placeOfSupply === partyState ? h : { ...h, placeOfSupply: partyState })); }, [partyState, posTouched, slug]);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const validDays = slug === "quotations" || slug === "proformas";
  useEffect(() => { if (!doc && company.data) setHead((h) => ({ ...h, terms: h.terms || company.data!.terms || "", contact: h.contact || company.data!.contactName || "", validUntil: h.validUntil || (validDays ? in30Days(h.date) : ""), dueDate: h.dueDate || (slug === "invoices" ? in30Days(h.date) : "") })); }, [company.data, doc, validDays, slug]);
  const set = (name: string) => (v: string) => setHead((h) => ({ ...h, [name]: v }));
  const line = (i: number, patch: Row) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const sums = lines.map(preview);
  const subtotal = sums.reduce((s, x) => s + x.taxable, 0), tax = sums.reduce((s, x) => s + x.tax, 0);

  async function save() {
    setBusy(true); setError(""); setErrors({});
    try {
      const body = {
        ...head, placeOfSupply: head.placeOfSupply || undefined,
        lines: lines.map((l) => ({ description: l.description, hsn: l.hsn, itemId: l.itemId || null, unit: l.unit, qty: Number(l.qty), rate: Number(l.rate), discount: Number(l.discount), tax: Number(l.tax) })),
      };
      const out = await api<Row>(doc ? `${slug}/${doc._id}` : slug, doc ? "PUT" : "POST", body);
      if (onClose) onClose();
      else router.push(`/${slug}/${out._id}`);
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(f);
      setError([(e as Error).message, ...Object.entries(f).filter(([n]) => n.startsWith("lines")).map(([n, m]) => `Line ${Number(n.split(".")[1] ?? 0) + 1} ${n.split(".")[2] ?? ""}: ${m}`)].join(" · "));
      setBusy(false);
    }
  }

  const pos = head.placeOfSupply || partyState;
  const homeState = company.data?.stateCode;
  const stateName = (c?: string) => (STATE_OPTIONS.find(([v]) => v === c)?.[1] ?? c ?? "").replace(/\s*\(\d+\)$/, "");
  const taxNote = slug !== "purchase-orders" && pos && homeState ? (pos === homeState ? { inter: false, text: `Within ${stateName(homeState)}: CGST + SGST` } : { inter: true, text: `Outside ${stateName(homeState)} (${stateName(pos)}): IGST applies` }) : null;
  const f = (name: string, lbl: string, extra: Partial<Field> = {}) => <Input f={{ name, label: lbl, ...extra }} value={head[name]} onChange={set(name)} error={errors[name]} />;
  return (
    <>
      <PageHead eyebrow={doc ? `${doc.number ?? "Draft"} · draft` : "Draft · not yet numbered"} title={`${doc ? "Edit" : "New"} ${k.one}`} />
      <Err m={error} />
      <div className="builder-layout">
        <div style={{ minWidth: 0 }}>
          <div className="builder-header-panel">
            <div className="builder-row">
              {f("partyId", k.partyLabel, { from: k.party, required: true })}
              {f("date", "Date", { type: "date", required: true })}
              {k.extra && f(k.extra[0], k.extra[1], { type: "date" })}
              {slug !== "purchase-orders" && <div>{f("placeOfSupply", "Place of supply", { options: STATE_OPTIONS, required: true })}{taxNote && <div className={`tax-badge ${taxNote.inter ? "inter" : ""}`} role="status">{taxNote.text}</div>}</div>}
              <div>
                <Input f={{ name: "contact", label: "Contact" }} value={head.contact} onChange={set("contact")} error={errors.contact} list="party-contacts" />
                <datalist id="party-contacts">{(party.data?.contacts ?? []).map((c: Row) => <option key={c.name} value={c.name}>{[c.role, c.phone].filter(Boolean).join(" · ")}</option>)}</datalist>
                <div className="field-hint">{(party.data?.contacts ?? []).length ? "Pick one of this party's contacts or type a name" : "Shown on the document"}</div>
              </div>
              {slug !== "purchase-orders" && f("shippingAddress", "Shipping address", { type: "textarea", hint: "Blank uses the customer's shipping address" })}
            </div>
          </div>
          <div className="line-items-panel">
            <table className="li-table">
              <thead><tr><th style={{ width: "34%" }}>Item</th><th>HSN</th><th>Qty</th><th>Unit</th><th>Rate</th><th>Disc %</th><th>Tax %</th><th>Amount</th><th /></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className="li-item">
                      <select aria-label="Stock item" value={l.itemId} onChange={(e) => { const it = items.data?.items.find((x) => x._id === e.target.value); line(i, it ? { itemId: it._id, description: it.name, hsn: it.hsn ?? "", unit: it.unit, rate: String(it.rate), tax: String(it.taxRate) } : { itemId: "" }); }}>
                        <option value="">Custom line</option>{items.data?.items.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                      </select>
                      <input aria-label="Description" placeholder="Description" value={l.description} onChange={(e) => line(i, { description: e.target.value })} style={{ marginTop: 6 }} />
                    </td>
                    <td data-label="HSN"><input aria-label="HSN code" className="mono" value={l.hsn} onChange={(e) => line(i, { hsn: e.target.value })} /></td>
                    <td data-label="Qty"><input aria-label="Quantity" className="mono" inputMode="decimal" value={l.qty} onChange={(e) => line(i, { qty: e.target.value })} /></td>
                    <td data-label="Unit"><input aria-label="Unit" value={l.unit} onChange={(e) => line(i, { unit: e.target.value })} /></td>
                    <td data-label="Rate (₹)"><input aria-label="Rate" className="mono" inputMode="decimal" value={l.rate} onChange={(e) => line(i, { rate: e.target.value })} /></td>
                    <td data-label="Disc %"><input aria-label="Discount percent" className="mono" inputMode="decimal" value={l.discount} onChange={(e) => line(i, { discount: e.target.value })} /></td>
                    <td data-label="Tax %"><input aria-label="Tax percent" className="mono" inputMode="decimal" value={l.tax} onChange={(e) => line(i, { tax: e.target.value })} /></td>
                    <td data-label="Amount"><span className="li-amount">{inr(sums[i].amount)}</span></td>
                    <td className="li-del"><button className="li-remove" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, j) => j !== i))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="add-line-row"><button className="add-line-btn" onClick={() => setLines([...lines, blankLine()])}>+ Add line item</button></div>
          </div>
          <div className="builder-header-panel" style={{ marginTop: 16 }}>{f("terms", "Terms and conditions (one per line)", { type: "textarea" })}</div>
        </div>
        <div className="totals-card">
          <div className="totals-row"><span className="totals-label">Subtotal</span><span className="totals-value">{inr(subtotal)}</span></div>
          <div className="totals-row"><span className="totals-label">Tax (GST)</span><span className="totals-value">{inr(tax)}</span></div>
          <div className="totals-row grand"><span className="totals-label">Grand total</span><span className="totals-value">{inr(subtotal + tax)}</span></div>
          <div className="builder-actions">
            <button className="btn-accent-sm" disabled={busy || !me} onClick={save}>{busy ? "Saving…" : "Save draft"}</button>
            <button className="btn-secondary" onClick={() => (onClose ? onClose() : router.back())}>Cancel</button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Hands the PDF to the phone's share sheet (WhatsApp, mail…). Hidden where the browser cannot share files. */
function ShareButton({ url, name }: { url: string; name: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [can, setCan] = useState(false);
  useEffect(() => { setCan(!!navigator.canShare?.({ files: [new File([""], "a.pdf", { type: "application/pdf" })] })); }, []);
  if (!can) return null;
  // iOS only allows sharing straight from a tap, so the first tap fetches and the next one shares if needed
  const share = async () => {
    try {
      let f = file;
      if (!f) {
        const res = await fetch(url);
        if (!res.ok) throw new Error("Could not load the PDF");
        f = new File([await res.blob()], name, { type: "application/pdf" });
        setFile(f);
      }
      await navigator.share({ files: [f], title: name });
    } catch (e) {
      const err = e as Error;
      if (err.name === "NotAllowedError") toast("PDF ready. Tap Share again.");
      else if (err.name !== "AbortError") toast(err.message, true);
    }
  };
  return <button type="button" className="btn-secondary" onClick={share}>Share</button>;
}

export function DocPage({ slug, id }: { slug: string; id: string }) {
  if (id === "new") return <Builder slug={slug} />;
  return <DocDetail slug={slug} id={id} />;
}

function DocDetail({ slug, id }: { slug: string; id: string }) {
  const k = KINDS[slug];
  const can = useCan();
  const router = useRouter();
  const { data: d, error, reload } = useLoad<Row>(`${slug}/${id}`);
  const warehouses = useLoad<{ items: Row[] }>(["purchase-orders", "invoices"].includes(slug) ? "warehouses?limit=100" : null);
  const [modal, setModal] = useState<"pay" | "cancel" | "receive" | "dispatch" | null>(null);
  const [editing, setEditing] = useState(false);
  const [requestId, setRequestId] = useState("");
  const act = useAction(reload);
  if (!d) return error ? <Err m={error} /> : <Loading />;
  const revisable = ["quotations", "proformas"].includes(slug) && ["sent", "rejected"].includes(d.status);
  if (editing && (d.status === "draft" || revisable)) return <Builder slug={slug} doc={d} onClose={() => { setEditing(false); reload(); }} />;
  const write = can(k.write);
  const post = (action: string, body: unknown = {}) => () => api(`${slug}/${id}/${action}`, "POST", body);
  const convert = (to: string, target: string) => async () => { const out = await api<Row>(`${slug}/${id}/convert-to-${to}`, "POST", {}); router.push(`/${target}/${out._id}`); };
  const btn = (text: string, fn: () => void, primary = false) => <button className={primary ? "btn-accent-sm" : "btn-secondary"} disabled={act.busy} onClick={fn}>{text}</button>;
  const pending = d.lines.map((l: Row, i: number) => ({ i, l, left: (l.qtyMilli - (l.receivedMilli ?? 0)) / 1000 })).filter((x: Row) => x.left > 0);
  const toSend = d.lines.map((l: Row, i: number) => ({ i, l, left: (l.qtyMilli - (l.dispatchedMilli ?? 0)) / 1000 })).filter((x: Row) => x.l.itemId && x.left > 0);
  const paidPct = d.totalPaise ? Math.round(((d.paidPaise ?? 0) / d.totalPaise) * 100) : 0;
  const live = ["sent", "accepted"].includes(d.status);
  return (
    <>
      <PageHead eyebrow={`${d.partyName} · ${day(d.date)}${d.sourceNumber ? ` · from ${d.sourceNumber}` : ""}${d.revision ? ` · revision ${d.revision}` : ""}`} title={d.number ?? "Draft invoice"}>
        <a className="btn-secondary" href={`/api/v1/${slug}/${id}/pdf`} target="_blank" rel="noreferrer">View / print PDF</a>
        <a className="btn-secondary" href={`/api/v1/${slug}/${id}/pdf?download=1`}>Download</a>
        <ShareButton url={`/api/v1/${slug}/${id}/pdf`} name={`${d.number ?? "draft"}.pdf`.replace(/\//g, "-")} />
        {write && revisable && btn("Edit / revise", () => setEditing(true))}
        {write && d.status === "draft" && <>{btn("Edit", () => setEditing(true))}{btn("Delete", () => act.run(async () => { await remove(`${slug}/${id}`); router.push(`/${slug}`); }, `Delete this draft ${k.one}?`))}</>}
        {write && slug !== "invoices" && d.status === "draft" && btn("Mark as sent", () => act.run(post("status", { status: "sent" })), true)}
        {write && slug === "invoices" && d.status === "draft" && btn("Issue invoice", () => act.run(post("issue"), "Issue this invoice? It gets a number and can no longer be edited."), true)}
        {write && ["quotations", "proformas"].includes(slug) && d.status === "sent" && <>{btn("Accepted", () => act.run(post("status", { status: "accepted" })))}{btn("Rejected", () => act.run(post("status", { status: "rejected" }), "Mark as rejected?"))}</>}
        {write && slug === "quotations" && live && btn("Convert to proforma", () => act.run(convert("proforma", "proformas")))}
        {write && ["quotations", "proformas"].includes(slug) && live && btn("Convert to tax invoice →", () => act.run(convert("invoice", "invoices")), true)}
        {write && slug === "invoices" && d.status === "issued" && !d.paidPaise && !d.lines.some((l: Row) => l.dispatchedMilli) && btn("Cancel invoice", () => setModal("cancel"))}
        {can("stock:write") && slug === "invoices" && ["issued", "partial", "paid"].includes(d.status) && toSend.length > 0 && btn("Dispatch goods", () => setModal("dispatch"))}
        {can("payments:write") && slug === "invoices" && ["issued", "partial"].includes(d.status) && btn("+ Record payment", () => { setRequestId(crypto.randomUUID()); setModal("pay"); }, true)}
        {write && slug === "purchase-orders" && ["draft", "sent"].includes(d.status) && btn("Cancel order", () => act.run(post("status", { status: "cancelled" }), "Cancel this purchase order?"))}
        {write && slug === "purchase-orders" && ["sent", "partial"].includes(d.status) && btn("Receive goods", () => setModal("receive"), true)}
      </PageHead>
      <Err m={act.error} />
      {d.revision && d.status === "draft" && <div className="draft-note" role="status">Revision {d.revision} saved. The client has not seen it yet: press <b>Mark as sent</b>, then share the new PDF.</div>}
      <div className="builder-layout">
        <div style={{ minWidth: 0 }}>
          <div className="line-items-panel">
            <table className="cards">
              <thead><tr><th>Description</th><th>Qty</th><th>Rate</th><th>Disc%</th><th>Tax%</th><th>Amount</th>{slug === "purchase-orders" && <th>Received</th>}{slug === "invoices" && <th>Dispatched</th>}</tr></thead>
              <tbody>{d.lines.map((l: Row, i: number) => <tr key={i}><td data-label="Item"><div className="item-name">{l.description}</div><div className="item-sku">{l.hsn ? `HSN ${l.hsn}` : "No HSN code"}</div></td><td data-label="Qty" className="qty">{l.qtyMilli / 1000} {l.unit}</td><td data-label="Rate" className="qty">{inr(l.ratePaise)}</td><td data-label="Disc %" className="qty">{l.discountBp / 100}</td><td data-label="Tax %" className="qty">{l.taxBp / 100}</td><td data-label="Amount" className="qty">{inr(l.amountPaise)}</td>{slug === "purchase-orders" && <td data-label="Received" className="qty">{(l.receivedMilli ?? 0) / 1000}</td>}{slug === "invoices" && <td data-label="Dispatched" className="qty">{l.itemId ? (l.dispatchedMilli ?? 0) / 1000 : "—"}</td>}</tr>)}</tbody>
            </table>
          </div>
          {d.terms && <div className="profile-card" style={{ marginTop: 14 }}><div className="section-title">Terms</div><div className="followup-note" style={{ whiteSpace: "pre-line" }}>{d.terms}</div></div>}
          {d.cancelReason && <div className="error" style={{ marginTop: 14 }}>Cancelled: {d.cancelReason}</div>}
        </div>
        <div>
          <div className="invoice-summary-card">
            <div style={{ marginBottom: 10 }}><Stamp s={d.displayStatus} /></div>
            {[["Subtotal", d.subtotalPaise], ...(d.igstPaise ? [["IGST", d.igstPaise]] : [["CGST", d.cgstPaise], ["SGST", d.sgstPaise]])].map(([n, v]) => <div key={n} className="totals-row"><span className="totals-label">{n}</span><span className="totals-value">{inr(v as number)}</span></div>)}
            <div className="totals-row grand"><span className="totals-label">Total</span><span className="totals-value">{inr(d.totalPaise)}</span></div>
            {slug === "invoices" && <><div className="pay-progress"><div className="pay-progress-fill" style={{ width: `${paidPct}%` }} /></div><div className="pay-summary"><span>{inr(d.paidPaise)} paid</span><span>{inr(d.duePaise)} due</span></div></>}
          </div>
          {slug === "invoices" && <>
            <div className="invoice-summary-card">
              <div className="section-title">Payment history</div>
              {!d.payments?.length && <div className="contact-role">No payments yet.</div>}
              {d.payments?.map((p: Row) => <div key={p._id} className="profile-meta-row"><span>{day(p.date)} {p.reference}</span><span>{inr(p.amountPaise)} {can("payments:write") && <button className="li-remove" aria-label="Remove payment" onClick={() => act.run(() => remove(`invoices/${id}/payments/${encodeURIComponent(p._id)}`), "Remove this payment?")}>✕</button>}</span></div>)}
            </div>
            {d.status !== "draft" && <div className="invoice-summary-card">
              <div className="section-title">Tally</div><Stamp s={d.tallyStatus} />
              <div className="field-hint">Tally is not connected yet. Record what was entered by hand.</div>
              {can("payments:write") && <div className="row-actions" style={{ justifyContent: "flex-start", marginTop: 10 }}>{["synced", "failed", "pending"].filter((s) => s !== d.tallyStatus).map((s) => <button key={s} className="icon-btn" onClick={() => act.run(post("tally", { status: s }))}>Mark {s}</button>)}</div>}
            </div>}
          </>}
        </div>
      </div>
      {modal === "pay" && <FormModal title="Record payment" submit="Record payment" onClose={() => setModal(null)} initial={{ amount: d.duePaise / 100, date: today() }}
        fields={[{ name: "amount", label: "Amount received (₹)", type: "number", required: true, hint: `Balance due ${inr(d.duePaise)}. Paying it all marks the invoice Paid.` }, { name: "date", label: "Payment date", type: "date", required: true }, { name: "reference", label: "Reference (optional)", hint: "UTR or cheque number" }]}
        onSubmit={async (v) => { await api(`invoices/${id}/payments`, "POST", { ...v, requestId }); reload(); }} />}
      {modal === "cancel" && <FormModal title="Cancel invoice" submit="Cancel invoice" initial={{}} onClose={() => setModal(null)} fields={[{ name: "reason", label: "Reason", type: "textarea", required: true }]} onSubmit={async (v) => { await post("cancel", v)(); reload(); }} />}
      {modal === "dispatch" && <FormModal title="Dispatch goods" submit="Dispatch" onClose={() => setModal(null)} initial={Object.fromEntries(toSend.map((x: Row) => [`q${x.i}`, x.left]))}
        fields={[{ name: "warehouseId", label: "From warehouse", options: (warehouses.data?.items ?? []).map((w) => [w._id, w.name]), required: true }, { name: "vehicle", label: "Vehicle number" }, ...toSend.map((x: Row): Field => ({ name: `q${x.i}`, label: `${x.l.description} (${x.left} ${x.l.unit} to send)`, type: "number" }))]}
        onSubmit={async (v) => { await post("dispatch", { warehouseId: v.warehouseId, vehicle: v.vehicle, lines: toSend.filter((x: Row) => v[`q${x.i}`] > 0).map((x: Row) => ({ index: x.i, qty: v[`q${x.i}`] })) })(); reload(); }} />}
      {modal === "receive" && <FormModal title="Receive goods" submit="Receive" onClose={() => setModal(null)} initial={Object.fromEntries(pending.map((x: Row) => [`q${x.i}`, x.left]))}
        fields={[{ name: "warehouseId", label: "Warehouse", options: (warehouses.data?.items ?? []).map((w) => [w._id, w.name]), required: true }, ...pending.map((x: Row): Field => ({ name: `q${x.i}`, label: `${x.l.description} (${x.left} ${x.l.unit} pending)`, type: "number" }))]}
        onSubmit={async (v) => { await post("receive", { warehouseId: v.warehouseId, lines: pending.filter((x: Row) => v[`q${x.i}`] > 0).map((x: Row) => ({ index: x.i, qty: v[`q${x.i}`] })) })(); reload(); }} />}
    </>
  );
}
