"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api, Row, useLoad, useCan, inr, day, when, label, initials, Stamp, today } from "./lib";
import { gstFill } from "./gst";
import { PictureButton } from "./website";
import { quickAdd } from "./select";
import { PageHead, Field, FormModal, List, Column, FilterDef, Err, Loading, useAction, remove, stateField, STATE_OPTIONS } from "./components";

const STAGES = ["new", "contacted", "quoted", "negotiation", "won", "lost"];
const opts = (a: string[]): [string, string][] => a.map((x) => [x, label(x)]);
const partyFields: Field[] = [
  { name: "gstin", label: "GSTIN", fill: gstFill(), hint: "Type the GSTIN and press Fetch details to fill the rest" }, { name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email" }, { name: "phone", label: "Phone", type: "tel" },
  { name: "legalName", label: "Legal name" }, { name: "gstRegisteredOn", label: "GST registration date", type: "date" }, { name: "gstStatus", label: "GST status" }, { name: "city", label: "City" }, stateField, { name: "address", label: "Billing address (one line per row)", type: "textarea" },
];
/** Customers can have goods delivered somewhere else. */
const customerFields: Field[] = [...partyFields, { name: "shippingAddress", label: "Shipping address (if different)", type: "textarea" }];
const dealFields: Field[] = [
  { name: "title", label: "Deal", required: true }, { name: "customerId", label: "Customer", from: "customers" }, { name: "leadName", label: "Lead name", hint: "For a lead that is not a customer yet" },
  { name: "value", label: "Value (₹)", type: "number", required: true }, { name: "stage", label: "Stage", options: opts(STAGES), required: true }, { name: "ownerId", label: "Owner", from: "people" }, { name: "notes", label: "Notes", type: "textarea" },
];
const followupFields: Field[] = [
  { name: "type", label: "Type", options: opts(["call", "email", "site_visit", "meeting"]), required: true }, { name: "note", label: "Note", type: "textarea", required: true },
  { name: "customerId", label: "Customer", from: "customers" }, { name: "dueDate", label: "Due date", type: "date", required: true }, { name: "dueTime", label: "Due time", type: "time" },
  { name: "dealId", label: "Deal", from: "deals" }, { name: "ownerId", label: "Owner", from: "people" }, { name: "done", label: "Done", type: "checkbox" },
];
const pick = (fields: Field[], r: Row) => Object.fromEntries(fields.map((f) => [f.name, r[f.name] ?? (f.type === "checkbox" ? false : "")]));
const dealBody = (r: Row) => ({ ...pick(dealFields, r), value: r.valuePaise / 100 });
const two = (a: React.ReactNode, b?: React.ReactNode) => <><div className="item-name">{a}</div><div className="item-sku">{b}</div></>;

interface Cfg { title: string; one: string; write: string; fields: Field[]; columns: Column[]; filters?: FilterDef[]; search?: string; blank?: Row; open?: (r: Row) => string }
export const RESOURCES: Record<string, Cfg> = {
  customers: { title: "Customers", one: "customer", write: "crm:write", fields: customerFields, search: "Search by name or GSTIN", open: (r) => `/customers/${r._id}`,
    columns: [
      { head: "Customer", sort: "name", cell: (r) => <div className="cust-name-cell"><div className="avatar sm">{initials(r.name)}</div><div>{two(r.name, r.email)}</div></div> },
      { head: "City", sort: "city", cell: (r) => r.city || "—" }, { head: "GSTIN", cell: (r) => <span className="item-sku">{r.gstin || "—"}</span> }, { head: "Open deals", cell: (r) => r.openDeals },
      { head: "Last invoice", cell: (r) => (r.lastInvoice ? `${day(r.lastInvoice.date)}, ${inr(r.lastInvoice.totalPaise)}` : "—") },
    ] },
  followups: { title: "Follow-ups", one: "follow-up", write: "crm:write", fields: followupFields, search: "Search notes", blank: { dueDate: today() },
    filters: [{ name: "type", label: "Type", options: opts(["call", "email", "site_visit", "meeting"]) }, { name: "ownerId", label: "Owner", from: "people" }, { name: "done", label: "Status", options: [["false", "Open"], ["true", "Done"]] }],
    columns: [
      { head: "Type", sort: "type", cell: (r) => <span className="followup-type">{label(r.type)}</span> }, { head: "Note", cell: (r) => two(r.note, [r.customerName, r.dealTitle].filter(Boolean).join(" · ")) },
      { head: "Due", sort: "dueDate", cell: (r) => `${day(r.dueDate)} ${r.dueTime}` }, { head: "Owner", cell: (r) => r.ownerName || "—" },
      { head: "Status", cell: (r) => <Stamp s={r.done ? "done" : r.dueDate < today() ? "overdue" : "pending"} /> },
    ] },
  vendors: { open: (r) => `/vendors/${r._id}`, title: "Vendors", one: "vendor", write: "purchase:write", fields: partyFields, search: "Search by name or GSTIN",
    columns: [{ head: "Vendor", sort: "name", cell: (r) => two(r.name, r.email) }, { head: "City", sort: "city", cell: (r) => r.city || "—" }, { head: "GSTIN", cell: (r) => r.gstin || "—" }, { head: "Phone", cell: (r) => r.phone || "—" }] },
  warehouses: { open: (r) => `/warehouses/${r._id}`, title: "Warehouses", one: "warehouse", write: "stock:write", search: "Search warehouses",
    fields: [{ name: "name", label: "Name", required: true }, { name: "city", label: "City" }, { name: "address", label: "Address", type: "textarea" }],
    columns: [{ head: "Warehouse", sort: "name", cell: (r) => r.name }, { head: "City", cell: (r) => r.city || "—" }, { head: "Address", cell: (r) => r.address || "—" }] },
  webproducts: { title: "Web products", one: "product", write: "site:write", search: "Search products", blank: { published: true, order: 0 },
    fields: [{ name: "name", label: "Name", required: true }, { name: "category", label: "Category", hint: "For example Waterproofing, Flooring, Grouting" }, { name: "brand", label: "Brand" }, { name: "summary", label: "Short summary", type: "textarea" }, { name: "description", label: "Description", type: "textarea", hint: "Blank line = new paragraph. “## ” heading, “- ” bullet." }, { name: "uses", label: "Where it is used (one per line)", type: "textarea" }, { name: "packSizes", label: "Pack sizes" }, { name: "featured", label: "Show on home page", type: "checkbox" }, { name: "published", label: "Visible on website", type: "checkbox" }, { name: "order", label: "Sort order (small numbers first)", type: "number" }],
    columns: [{ head: "Product", sort: "name", cell: (r) => two(r.name, r.brand) }, { head: "Category", sort: "category", cell: (r) => r.category || "—" }, { head: "Picture", cell: (r) => (r.image ? "Yes" : "—") }, { head: "Status", cell: (r) => <Stamp s={r.published ? "active" : "draft"} /> }],
    filters: [{ name: "published", label: "Visibility", options: [["true", "Visible"], ["false", "Hidden"]] }] },
  webbrands: { title: "Brands", one: "brand", write: "site:write", search: "Search brands", blank: { published: true, order: 0 },
    fields: [{ name: "name", label: "Name", required: true }, { name: "summary", label: "What they make", type: "textarea" }, { name: "website", label: "Website link" }, { name: "published", label: "Visible on website", type: "checkbox" }, { name: "order", label: "Sort order", type: "number" }],
    columns: [{ head: "Brand", sort: "name", cell: (r) => r.name }, { head: "About", cell: (r) => r.summary || "—" }, { head: "Status", cell: (r) => <Stamp s={r.published ? "active" : "draft"} /> }] },
  webguides: { title: "Guides", one: "guide", write: "site:write", search: "Search guides", blank: { published: true, order: 0, category: "Buying guide" },
    fields: [{ name: "title", label: "Title", required: true }, { name: "category", label: "Type", required: true, options: [["Buying guide", "Buying guide"], ["Product list", "Product list"], ["Technical note", "Technical note"]] }, { name: "summary", label: "Short summary", type: "textarea" }, { name: "body", label: "Text", type: "textarea", hint: "Blank line = new paragraph. “## ” heading, “- ” bullet." }, { name: "published", label: "Visible on website", type: "checkbox" }, { name: "order", label: "Sort order", type: "number" }],
    columns: [{ head: "Guide", sort: "title", cell: (r) => two(r.title, r.category) }, { head: "Status", cell: (r) => <Stamp s={r.published ? "active" : "draft"} /> }] },
  webpages: { title: "Extra pages", one: "page", write: "site:write", search: "Search pages", blank: { published: true, order: 0 },
    fields: [{ name: "title", label: "Title", required: true }, { name: "body", label: "Text", type: "textarea", hint: "Blank line = new paragraph. “## ” heading, “- ” bullet." }, { name: "showInNav", label: "Show in the top menu", type: "checkbox" }, { name: "published", label: "Visible on website", type: "checkbox" }, { name: "order", label: "Sort order", type: "number" }],
    columns: [{ head: "Page", sort: "title", cell: (r) => two(r.title, `/p/${r.slug}`) }, { head: "In menu", cell: (r) => (r.showInNav ? "Yes" : "—") }, { head: "Status", cell: (r) => <Stamp s={r.published ? "active" : "draft"} /> }] },
  enquiries: { title: "Enquiries", one: "enquiry", write: "crm:write", search: "Search name, phone or message",
    fields: [{ name: "kind", label: "Type", required: true, options: [["quote", "Quote request"], ["contact", "Contact message"]] }, { name: "name", label: "Name", required: true }, { name: "company", label: "Company" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "city", label: "City" }, { name: "message", label: "Message", type: "textarea" }, { name: "status", label: "Status", required: true, options: [["new", "New"], ["contacted", "Contacted"], ["closed", "Closed"]] }],
    columns: [{ head: "From", sort: "name", cell: (r) => two(r.name, r.company) }, { head: "Contact", cell: (r) => two(r.phone || "—", r.email) }, { head: "Message", cell: (r) => <span>{(r.message || "").slice(0, 90)}</span> }, { head: "Type", cell: (r) => (r.kind === "quote" ? "Quote" : "Contact") }, { head: "Status", sort: "status", cell: (r) => <Stamp s={r.status} /> }],
    filters: [{ name: "status", label: "Status", options: [["new", "New"], ["contacted", "Contacted"], ["closed", "Closed"]] }, { name: "kind", label: "Type", options: [["quote", "Quote request"], ["contact", "Contact message"]] }] },
  items: { open: (r) => `/items/${r._id}`, title: "Stock items", one: "stock item", write: "stock:write", search: "Search by product name",
    fields: [{ name: "name", label: "Product name", required: true }, { name: "hsn", label: "HSN/SAC code", required: true, hint: "4 to 8 digits. Needed on every invoice" }, { name: "unit", label: "Unit", required: true, hint: "BAG, KG, LTR, TON…" }, { name: "rate", label: "Rate (₹)", type: "number", hint: "Optional. Can be filled in on each quotation or invoice" }, { name: "taxRate", label: "GST %", type: "number", required: true }, { name: "reorderLevel", label: "Reorder level", type: "number", hint: "Optional. You are marked low when stock falls to this" }, { name: "openingQty", label: "Quantity in stock", type: "number", addOnly: true, required: true, hint: "Added to the warehouse below as opening stock" }, { name: "openingWarehouse", label: "Warehouse", from: "warehouses", addOnly: true, required: true, hint: "Where this quantity is kept" }],
    columns: [{ head: "Item", sort: "name", cell: (r) => two(r.name, r.hsn ? `HSN ${r.hsn}` : "") }, { head: "Rate", cell: (r) => (r.rate ? <span className="qty">{inr(Math.round(r.rate * 100))} / {r.unit}</span> : <span className="qty">Not set</span>) }, { head: "GST", cell: (r) => `${r.taxRate}%` }, { head: "Warehouse", cell: (r) => (r.where?.length ? <div className="wh-list">{r.where.map((w: Row) => <span key={w.id} className="wh-chip" title={`${w.qty} ${r.unit} in ${w.name}`}>{w.name} <b>{w.qty}</b></span>)}</div> : <span className="qty">No stock</span>) }, { head: "On hand", cell: (r) => <span className="qty">{r.onHand} {r.unit}</span> }, { head: "Level", cell: (r) => <Stamp s={r.low ? "low" : "active"} /> }] },
};

/** saves one record of a list; for a new stock item it also books the opening quantity */
async function saveRecord(name: string, v: Row, editId?: string, keep: Row = {}) {
  const { openingQty, openingWarehouse, ...rest } = v;
  const qty = Number(openingQty || 0);
  if (!editId && name === "items" && (openingQty == null || openingQty === "")) throw new Error("Enter the quantity in stock");
  if (!editId && name === "items" && !openingWarehouse) throw new Error("Choose the warehouse for this quantity");
  if (qty < 0) throw new Error("Quantity cannot be negative");
  const saved = await api(editId ? `${name}/${editId}` : name, editId ? "PUT" : "POST", { ...(name === "items" ? rest : v), ...keep });
  if (!editId && name === "items" && qty > 0) await api("stock/moves", "POST", { kind: "in", itemId: saved._id, warehouseId: openingWarehouse, qty, note: "Opening stock" });
  return saved;
}

// drop-downs offer "+ Add new" for these lists, so nobody has to leave a form to create a customer, vendor, warehouse or item
const QUICK = ["customers", "vendors", "warehouses", "items"];
quickAdd.can = (r, can) => QUICK.includes(r) && !!RESOURCES[r] && can(RESOURCES[r].write);
quickAdd.render = (r, typed, onSaved, onClose) => {
  const cfg = RESOURCES[r];
  return <FormModal title={`Add ${cfg.one}`} fields={cfg.fields} initial={{ ...(cfg.blank ?? {}), ...(typed ? { name: typed } : {}) }} onClose={onClose} submit={`Save ${cfg.one}`}
    onSubmit={async (v) => { onSaved(await saveRecord(r, v)); }} />;
};

export function ResourcePage({ name }: { name: string }) {
  const cfg = RESOURCES[name];
  const can = useCan();
  const router = useRouter();
  const [edit, setEdit] = useState<Row | null>(null);
  const [qtyItem, setQty] = useState<Row | null>(null);
  const [version, setVersion] = useState(0);
  const done = () => setVersion((v) => v + 1);
  const { run, error } = useAction(done);
  return (
    <>
      <PageHead title={cfg.title}>{can(cfg.write) && <button className="btn-accent-sm" onClick={() => setEdit({})}>+ Add {cfg.one}</button>}</PageHead>
      <Err m={error} />
      <List path={name} dates={name === "followups" ? "Due date" : "Added"} columns={cfg.columns} filters={cfg.filters} search={cfg.search} version={version} emptyText={`No ${cfg.title.toLowerCase()} yet.`}
        onRow={cfg.open ? (r) => router.push(cfg.open!(r)) : undefined}
        actions={can(cfg.write) ? (r) => (
          <>
            {name === "followups" && !r.done && <button className="icon-btn" onClick={() => run(() => api(`followups/${r._id}`, "PUT", { ...pick(followupFields, r), done: true }))}>Mark done</button>}
            {name === "items" && can("stock:write") && <button className="icon-btn qty-btn" onClick={() => setQty(r)}>± Quantity</button>}
            {name === "webproducts" && <PictureButton product={r} onDone={done} />}
            {name === "enquiries" && r.status === "new" && <button className="icon-btn" onClick={() => run(() => api(`enquiries/${r._id}`, "PUT", { ...pick(cfg.fields, r), status: "contacted" }))}>Mark contacted</button>}
            <button className="icon-btn" onClick={() => setEdit(r)}>Edit</button>
            <button className="icon-btn danger" onClick={() => run(() => remove(`${name}/${r._id}`), `Delete this ${cfg.one}? This cannot be undone.`)}>Delete</button>
          </>
        ) : undefined} />
      {qtyItem && <QuantityModal item={qtyItem} onClose={() => setQty(null)} onDone={() => { setQty(null); done(); }} />}
      {edit && <FormModal draft={edit._id ? undefined : `add:${name}`} title={`${edit._id ? "Edit" : "Add"} ${cfg.one}`} fields={cfg.fields.filter((f) => !f.addOnly || !edit._id)} initial={edit._id ? pick(cfg.fields, edit) : cfg.blank ?? {}} onClose={() => setEdit(null)}
        onSubmit={async (v) => {
          // customers carry contacts and tags that this form does not edit
          const keep = name === "customers" && edit._id ? { contacts: edit.contacts, tags: edit.tags } : {};
          await saveRecord(name, v as Row, edit._id, keep);
          done();
        }} />}
    </>
  );
}

const contactFields: Field[] = [{ name: "name", label: "Name", required: true }, { name: "role", label: "Role" }, { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "primary", label: "Primary contact", type: "checkbox" }];

export function CustomerProfile({ id }: { id: string }) {
  const can = useCan();
  const router = useRouter();
  const sales = can("sales:read");
  const c = useLoad<Row>(`customers/${id}`);
  const deals = useLoad<{ items: Row[] }>(`deals?customerId=${id}&limit=100`);
  const fus = useLoad<{ items: Row[] }>(`followups?customerId=${id}&done=false&sort=dueDate&limit=50`);
  const inv = useLoad<{ items: Row[] }>(sales ? `invoices?partyId=${id}&limit=20` : null);
  const quo = useLoad<{ items: Row[] }>(sales ? `quotations?partyId=${id}&limit=20` : null);
  const pro = useLoad<{ items: Row[] }>(sales ? `proformas?partyId=${id}&limit=20` : null);
  const [modal, setModal] = useState<{ kind: "edit" | "contact" | "followup" | "tags"; index?: number } | null>(null);
  const { run, error } = useAction(() => { c.reload(); fus.reload(); });
  if (!c.data) return c.error ? <Err m={c.error} /> : <Loading />;
  const r = c.data;
  const put = (patch: Row) => api(`customers/${id}`, "PUT", { ...pick(customerFields, r), contacts: r.contacts, tags: r.tags, ...patch });
  const tagged = (list: Row[] | undefined, slug: string): Row[] => (list ?? []).map((d) => ({ ...d, slug }));
  const docs = [...tagged(inv.data?.items, "invoices"), ...tagged(pro.data?.items, "proformas"), ...tagged(quo.data?.items, "quotations")].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <PageHead eyebrow={[r.city, r.gstin].filter(Boolean).join(" · ")} title={r.name}>
        {can("crm:write") && <button className="btn-secondary" onClick={() => setModal({ kind: "edit" })}>Edit</button>}
        {can("sales:write") && <button className="btn-accent-sm" onClick={() => router.push(`/quotations/new?party=${id}`)}>+ New quotation</button>}
      </PageHead>
      <Err m={error} />
      <div className="profile-layout">
        <div>
          <div className="profile-card">
            <div className="profile-avatar">{initials(r.name)}</div><div className="profile-name">{r.name}</div><div className="profile-sub">{r.address || r.city}</div>
            {[["GSTIN", r.gstin], ["Phone", r.phone], ["Email", r.email], ["State", STATE_OPTIONS.find(([v]) => v === r.stateCode)?.[1] ?? r.stateCode], ["Lifetime value", inr(r.lifetimePaise)]].map(([k, v]) => <div key={k} className="profile-meta-row"><span>{k}</span><span>{v || "—"}</span></div>)}
            <div className="tag-row" style={{ flexWrap: "wrap", marginTop: 10 }}>{r.tags.map((t: string) => <span key={t} className="tag">{t}</span>)}{can("crm:write") && <button className="tag" onClick={() => setModal({ kind: "tags" })}>Edit tags</button>}</div>
          </div>
          <div className="profile-card" style={{ marginTop: 14 }}>
            <div className="section-title">Contacts</div>
            {r.contacts.length === 0 && <div className="contact-role">No contacts yet.</div>}
            {r.contacts.map((p: Row, i: number) => (
              <div key={i} className="contact-item"><div className="avatar sm">{initials(p.name)}</div>
                <div style={{ flex: 1 }}><div className="contact-name">{p.name}</div><div className="contact-role">{[p.role, p.primary && "Primary", p.phone, p.email].filter(Boolean).join(" · ")}</div></div>
                {can("crm:write") && <><button className="icon-btn" onClick={() => setModal({ kind: "contact", index: i })}>Edit</button><button className="icon-btn danger" aria-label={`Remove ${p.name}`} onClick={() => run(() => put({ contacts: r.contacts.filter((_: Row, j: number) => j !== i) }), "Remove this contact?")}>✕</button></>}
              </div>
            ))}
            {can("crm:write") && <button className="add-line-btn" onClick={() => setModal({ kind: "contact" })}>+ Add contact</button>}
          </div>
        </div>
        <div>
          <div className="profile-card" style={{ marginBottom: 14 }}>
            <div className="section-title">Open follow-ups</div>
            {fus.data?.items.length === 0 && <div className="contact-role">Nothing due.</div>}
            {fus.data?.items.map((f) => (
              <div key={f._id} className="followup-item"><div style={{ flex: 1 }}><div className="followup-type">{label(f.type)}</div><div className="followup-note">{f.note}</div><div className="followup-due">Due {day(f.dueDate)} {f.dueTime}</div></div>
                {can("crm:write") && <button className="btn-secondary" onClick={() => run(() => api(`followups/${f._id}`, "PUT", { ...pick(followupFields, f), done: true }))}>Mark done</button>}</div>
            ))}
            {can("crm:write") && <button className="add-line-btn" onClick={() => setModal({ kind: "followup" })}>+ Add follow-up</button>}
          </div>
          <div className="profile-card" style={{ marginBottom: 14 }}>
            <div className="section-title">Deals</div>
            {deals.data?.items.length === 0 && <div className="contact-role">No deals yet.</div>}
            <div className="scroll" hidden={!deals.data?.items.length}><table className="cards"><thead><tr><th>Deal</th><th>Stage</th><th>Value</th></tr></thead>
              <tbody>{deals.data?.items.map((d) => <tr key={d._id}><td data-label="Deal">{d.title}</td><td data-label="Stage"><Stamp s={d.stage} /></td><td data-label="Value" className="qty">{inr(d.valuePaise)}</td></tr>)}</tbody></table></div>
          </div>
          {sales && <div className="profile-card">
            <div className="section-title">Recent documents</div>
            {docs.length === 0 && <div className="contact-role">No documents yet.</div>}
            <div className="scroll" hidden={!docs.length}><table className="cards"><thead><tr><th>Document</th><th>Date</th><th>Status</th><th>Amount</th></tr></thead>
              <tbody>{docs.map((d) => <tr key={d._id} className="click" onClick={() => router.push(`/${d.slug}/${d._id}`)}><td data-label="Document" className="item-sku">{d.number ?? "Draft invoice"}</td><td data-label="Date">{day(d.date)}</td><td data-label="Status"><Stamp s={d.displayStatus} /></td><td data-label="Amount" className="qty">{inr(d.totalPaise)}</td></tr>)}</tbody></table></div>
          </div>}
        </div>
      </div>
      {modal?.kind === "edit" && <FormModal title="Edit customer" fields={customerFields} initial={pick(customerFields, r)} onClose={() => setModal(null)} onSubmit={async (v) => { await put(v); c.reload(); }} />}
      {modal?.kind === "tags" && <FormModal title="Tags" fields={[{ name: "tags", label: "Tags, separated by commas" }]} initial={{ tags: r.tags.join(", ") }} onClose={() => setModal(null)} onSubmit={async (v) => { await put({ tags: v.tags.split(",").map((t: string) => t.trim()).filter(Boolean) }); c.reload(); }} />}
      {modal?.kind === "contact" && <FormModal title="Contact" fields={contactFields} initial={modal.index !== undefined ? r.contacts[modal.index] : {}} onClose={() => setModal(null)}
        onSubmit={async (v) => { const list = [...r.contacts]; if (modal.index !== undefined) list[modal.index] = v; else list.push(v); await put({ contacts: list }); c.reload(); }} />}
      {modal?.kind === "followup" && <FormModal title="Add follow-up" fields={followupFields.filter((f) => f.name !== "customerId").map((f) => (f.name === "dealId" ? { ...f, from: `deals?customerId=${id}` } : f))} initial={{ dueDate: today(), type: "call" }} onClose={() => setModal(null)}
        onSubmit={async (v) => { await api("followups", "POST", { ...v, customerId: id }); fus.reload(); }} />}
    </>
  );
}

export function Pipeline() {
  const can = useCan();
  const write = can("crm:write");
  const [range, setRange] = useState<{ from: string; to: string; preset: string }>({ from: today(), to: today(), preset: "today" });
  const { data, error, reload } = useLoad<{ items: Row[]; total: number }>(`deals?limit=100${range.from ? `&from=${range.from}` : ""}${range.to ? `&to=${range.to}` : ""}`);
  const [edit, setEdit] = useState<Row | null>(null);
  const [over, setOver] = useState("");
  const [follow, setFollow] = useState<Row | null>(null);
  const [newClient, setNewClient] = useState(false);
  const [mobileStage, setMobileStage] = useState("new");
  const act = useAction(reload);
  const router = useRouter();
  if (!data) return error ? <Err m={error} /> : <Loading />;
  const move = (dealId: string, stage: string) => {
    const d = data.items.find((x) => x._id === dealId);
    if (d && d.stage !== stage) act.run(() => api(`deals/${dealId}`, "PUT", { ...dealBody(d), stage }));
  };
  const ago = (n: number) => new Date(Date.parse(today()) - n * 864e5).toISOString().slice(0, 10);
  const presets: [string, string, string, string][] = [["today", "Today", today(), today()], ["week", "Last 7 days", ago(6), today()], ["month", "Last 30 days", ago(29), today()], ["all", "All time", "", ""]];
  const mk = (d: Row, from: string, to: string, route: string) => act.run(async () => { const out = await api<Row>(`${from}/${d.docs.find((x: Row) => x.type === (from === "quotations" ? "quotation" : "proforma")).id}/convert-to-${to}`, "POST", {}); router.push(`/${route}/${out._id}`); });
  const nextSteps = (d: Row) => {
    const last = (t: string) => [...(d.docs ?? [])].reverse().find((x: Row) => x.type === t);
    const q = last("quotation"), pi = last("proforma"), inv = last("invoice");
    const sales = can("sales:write");
    const go = (path: string, text: string, primary = false) => <button key={text} className={`kc-btn ${primary ? "primary" : ""}`} onClick={() => router.push(path)}>{text}</button>;
    if (inv) {
      if (inv.status === "draft") return go(`/invoices/${inv.id}`, "Issue invoice", true);
      if (["issued", "partial"].includes(inv.status)) return <>{go(`/invoices/${inv.id}`, "Record payment", true)}<span className="kc-note">{inr(inv.totalPaise - inv.paidPaise)} due</span></>;
      return <span className="kc-note ok">{inv.status === "paid" ? "Paid in full" : `Invoice ${label(inv.status)}`}</span>;
    }
    if (pi) {
      if (pi.status === "draft") return go(`/proformas/${pi.id}`, "Send proforma", true);
      if (["sent", "accepted"].includes(pi.status) && sales) return <>{<button className="kc-btn primary" disabled={act.busy} onClick={() => mk(d, "proformas", "invoice", "invoices")}>Make invoice</button>}</>;
      return go(`/proformas/${pi.id}`, "Open proforma");
    }
    if (q) {
      if (q.status === "draft") return go(`/quotations/${q.id}`, "Send quotation", true);
      if (["sent", "accepted"].includes(q.status) && sales) return <><button className="kc-btn primary" disabled={act.busy} onClick={() => mk(d, "quotations", "proforma", "proformas")}>Make proforma</button><button className="kc-btn" disabled={act.busy} onClick={() => mk(d, "quotations", "invoice", "invoices")}>Make invoice</button></>;
      return go(`/quotations/${q.id}`, "Open quote");
    }
    return d.customerId && sales ? go(`/quotations/new?party=${d.customerId}&deal=${d._id}`, "Make quotation", true) : null;
  };
  const open = data.items.filter((d) => !["won", "lost"].includes(d.stage)).reduce((s, d) => s + d.valuePaise, 0);
  return (
    <>
      <PageHead eyebrow={`${inr(open)} in open pipeline${data.total > 100 ? " (latest 100 deals)" : ""}`} title="Pipeline">{write && can("crm:write") && <button className="btn-secondary" onClick={() => setNewClient(true)}>+ New client</button>}{write && <button className="btn-accent-sm" onClick={() => setEdit({})}>+ Add deal</button>}</PageHead>
      <Err m={act.error} />
      <div className="range-bar" role="group" aria-label="Show deals active in">
        <span className="range-label">Active in</span>
        {presets.map(([key, text, from, to]) => <button key={key} type="button" className={`chip ${range.preset === key ? "on" : ""}`} aria-pressed={range.preset === key} onClick={() => setRange({ from, to, preset: key })}>{text}</button>)}
        <label className="range-date">From <input type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange({ ...range, from: e.target.value, preset: "custom" })} /></label>
        <label className="range-date">To <input type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange({ ...range, to: e.target.value, preset: "custom" })} /></label>
        <span className="range-count">{data.total} deal{data.total === 1 ? "" : "s"}</span>
      </div>
      <div className="stage-tabs" role="tablist" aria-label="Stage">{STAGES.map((st) => <button key={st} role="tab" aria-selected={mobileStage === st} className={mobileStage === st ? "on" : ""} onClick={() => setMobileStage(st)}>{label(st)} <b>{data.items.filter((d) => d.stage === st).length}</b></button>)}</div>
      <div className="kanban">
        {STAGES.map((stage) => {
          const cards = data.items.filter((d) => d.stage === stage);
          return (
            <div key={stage} className={`kanban-col ${stage} ${over === stage ? "over" : ""} ${mobileStage === stage ? "m-on" : ""}`} onDragOver={(e) => { if (write) { e.preventDefault(); setOver(stage); } }} onDragLeave={() => setOver("")}
              onDrop={(e) => { e.preventDefault(); setOver(""); move(e.dataTransfer.getData("text"), stage); }}>
              <div className="kanban-col-head"><span className="kanban-col-title">{label(stage)}</span><span className="kanban-col-count">{cards.length}</span></div>
              {!cards.length && <div className="kanban-empty">No deals</div>}
              {cards.map((d) => (
                <div key={d._id} className={`kanban-card ${stage === "lost" ? "lost" : ""}`} draggable={write} onDragStart={(e) => e.dataTransfer.setData("text", d._id)}>
                  <div className="kanban-card-title">{d.quotationId ? <a href={`/quotations/${d.quotationId}`} onClick={(e) => { e.preventDefault(); router.push(`/quotations/${d.quotationId}`); }}>{d.title}</a> : d.title}</div>
                  <div className="kanban-card-cust">{d.customerName || d.leadName || "—"}</div>
                  <div className="kanban-card-foot"><span className="kanban-card-value">{inr(d.valuePaise)}</span>{d.ownerName && <div className="avatar sm" title={d.ownerName}>{initials(d.ownerName)}</div>}</div>
                  <div className="kc-chain" aria-label="Documents">{(["quotation", "proforma", "invoice"] as const).map((t) => { const x = [...(d.docs ?? [])].reverse().find((y: Row) => y.type === t); return x
                    ? <a key={t} className={`kc-doc ${x.status}`} href={`/${t === "quotation" ? "quotations" : t === "proforma" ? "proformas" : "invoices"}/${x.id}`} onClick={(e) => { e.preventDefault(); router.push(`/${t === "quotation" ? "quotations" : t === "proforma" ? "proformas" : "invoices"}/${x.id}`); }} title={`${x.number ?? "Draft"} · ${label(x.status)}`}><span>{t === "quotation" ? "Quote" : t === "proforma" ? "Proforma" : "Invoice"}</span><b>{label(x.status)}</b></a>
                    : <span key={t} className="kc-doc none"><span>{t === "quotation" ? "Quote" : t === "proforma" ? "Proforma" : "Invoice"}</span><b>—</b></span>; })}</div>
                  {write && <>
                    <div className="kc-actions">{nextSteps(d)}</div>
                    {["quoted", "negotiation", "contacted", "new"].includes(stage) && <div className="kc-actions">
                      {stage === "new" && <button className="kc-btn" onClick={() => move(d._id, "contacted")}>Contacted</button>}
                      {stage === "quoted" && <button className="kc-btn" onClick={() => move(d._id, "negotiation")}>Negotiate</button>}
                      {["quoted", "negotiation"].includes(stage) && <><button className="kc-btn won" onClick={() => move(d._id, "won")}>Won</button><button className="kc-btn lost" onClick={() => move(d._id, "lost")}>Lost</button></>}
                    </div>}
                    {["won", "lost"].includes(stage) && <div className="kc-actions"><button className="kc-btn" onClick={() => move(d._id, "negotiation")}>Reopen</button></div>}
                    <div className="kc-more">
                      <button className="linklike" onClick={() => setFollow({ type: "call", dueDate: today(), customerId: d.customerId ?? "", dealId: d._id, note: "" })}>+ Follow-up</button>
                      <button className="linklike" onClick={() => setEdit(d)}>Edit</button>
                      <button className="linklike danger" onClick={() => act.run(() => remove(`deals/${d._id}`), "Delete this deal?")}>Delete</button>
                    </div>
                  </>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {newClient && quickAdd.render("customers", "", (c) => { setNewClient(false); setEdit({ stage: "new", customerId: c._id, title: `${c.name} enquiry` }); }, () => setNewClient(false))}
      {follow && <FormModal title="Add follow-up" fields={followupFields} initial={follow} onClose={() => setFollow(null)} onSubmit={async (v) => { await api("followups", "POST", v); reload(); }} />}
      {edit && <FormModal draft={edit._id ? undefined : "add:deal"} title={edit._id ? "Edit deal" : "Add deal"} fields={dealFields} initial={edit._id ? dealBody(edit) : { stage: "new" }} onClose={() => setEdit(null)}
        onSubmit={async (v) => { await api(edit._id ? `deals/${edit._id}` : "deals", edit._id ? "PUT" : "POST", v); reload(); }} />}
    </>
  );
}

/** A vendor, stock item or warehouse with everything linked to it. */

/** quick stock update for one item: add, remove or move between warehouses, written to the movement log */
export function QuantityModal({ item, onClose, onDone }: { item: Row; onClose: () => void; onDone: () => void }) {
  const fields: Field[] = [
    { name: "kind", label: "What happened", type: "select", required: true, options: [["in", "Stock received (add)"], ["out", "Stock used or sold (remove)"], ["transfer", "Move to another warehouse"]] },
    { name: "warehouseId", label: "Warehouse", type: "select", from: "warehouses", required: true },
    { name: "toWarehouseId", label: "Move to warehouse", from: "warehouses", showWhen: (v) => v.kind === "transfer" },
    { name: "qty", label: `Quantity (${item.unit ?? "units"})`, type: "number", inputMode: "decimal", required: true },
    { name: "note", label: "Note", type: "textarea", maxLength: 300, hint: "Optional. Supplier, bill number, reason" },
  ];
  return <FormModal title={`Update quantity: ${item.name}`} submit="Save quantity" fields={fields} initial={{ kind: "in" }} onClose={onClose}
    onSubmit={async (v) => {
      const qty = Number(v.qty);
      if (!(qty > 0)) throw new Error("Enter a quantity above zero");
      if (v.kind === "transfer" && !v.toWarehouseId) throw new Error("Choose the warehouse to move to");
      await api("stock/moves", "POST", { kind: v.kind, itemId: item._id, warehouseId: v.warehouseId, ...(v.kind === "transfer" ? { toWarehouseId: v.toWarehouseId } : {}), qty, note: v.note ?? "" });
      onDone();
    }} />;
}

export function RecordPage({ name, id }: { name: "vendors" | "items" | "warehouses"; id: string }) {
  const cfg = RESOURCES[name];
  const can = useCan();
  const router = useRouter();
  const { data: r, error, reload } = useLoad<Row>(`${name}/${id}`);
  const [qtyOpen, setQtyOpen] = useState(false);
  const [logV, setLogV] = useState(0);
  if (!r) return error ? <Err m={error} /> : <Loading />;
  const facts = cfg.fields.filter((f) => f.name !== "name").map((f) => [f.label, f.options?.find(([v]) => v === r[f.name])?.[1] ?? r[f.name]]);
  return (
    <>
      <PageHead eyebrow={cfg.one} title={r.name}>{name === "items" && can("stock:write") && <button className="btn-accent-sm" onClick={() => setQtyOpen(true)}>± Update quantity</button>}</PageHead>
      {qtyOpen && <QuantityModal item={r} onClose={() => setQtyOpen(false)} onDone={() => { setQtyOpen(false); setLogV((v) => v + 1); reload(); }} />}
      <div className="profile-layout">
        <div className="profile-card">{facts.map(([k, v]) => <div key={k} className="profile-meta-row"><span>{k}</span><span>{v === "" || v === undefined ? "—" : v}</span></div>)}</div>
        <div style={{ minWidth: 0 }}>
          {r.stock && <div className="profile-card" style={{ marginBottom: 14 }}>
            <div className="section-title">{name === "items" ? "Stock by warehouse" : "Stock held"}</div>
            {!r.stock.length ? <div className="contact-role">No stock.</div> : <table><tbody>{r.stock.map((s: Row) => <tr key={s.id} className="click" onClick={() => router.push(`/${name === "items" ? "warehouses" : "items"}/${s.id}`)}><td>{s.name}</td><td className="qty">{s.qty} {s.unit}</td></tr>)}</tbody></table>}
          </div>}
          {name === "items" && <><div className="section-title">Stock log</div><List key={logV} version={logV} path={`stock/moves?itemId=${id}`} emptyText="No movements yet." columns={[
            { head: "Added on", cell: (m) => when(m.createdAt) }, { head: "Type", cell: (m) => label(m.kind) }, { head: "Warehouse", cell: (m) => m.warehouseName }, { head: "Quantity", cell: (m) => <span className="qty">{m.qty > 0 ? "+" : ""}{m.qty}</span> }, { head: "By", cell: (m) => m.by ?? "—" }, { head: "Note", cell: (m) => m.note || "—" }, { head: "Document", cell: (m) => m.sourceNumber ?? "—" },
          ]} /></>}
          {name === "vendors" && can("purchase:read") && <><div className="section-title">Purchase orders</div><List path={`purchase-orders?partyId=${id}`} emptyText="No purchase orders yet." onRow={(d) => router.push(`/purchase-orders/${d._id}`)} columns={[
            { head: "Number", cell: (d) => d.number }, { head: "Date", cell: (d) => day(d.date) }, { head: "Amount", cell: (d) => <span className="qty">{inr(d.totalPaise)}</span> }, { head: "Status", cell: (d) => <Stamp s={d.displayStatus} /> },
          ]} /></>}
        </div>
      </div>
    </>
  );
}
