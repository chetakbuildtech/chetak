"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, Row, useLoad, useCan, useMe, inr, day, when, label, Stamp } from "./lib";
import { gstFill } from "./gst";
import { toast } from "./feedback";
import { Onboarding } from "./onboarding";
import { PageHead, Field, FormModal, List, Err, Loading, Input, fieldErrors, useAction, remove, stateField, stateFromGstin } from "./components";

const ROLES: [string, string][] = ["SUPER_ADMIN", "MANAGER", "SALES", "ACCOUNTS", "VIEWER"].map((r) => [r, label(r)]);
const pw = (required: boolean): Field => ({ name: "password", label: required ? "Password" : "New password (optional)", type: "password", required, hint: "At least 10 characters with a letter and a number" });

export function Dashboard() {
  const { data: d, error } = useLoad<Row>("dashboard");
  if (!d) return error ? <Err m={error} /> : <Loading />;
  const stat = (href: string, name: string, value: React.ReactNode, sub: string) => <Link className="stat" href={href}><div className="page-eyebrow">{name}</div><b>{value}</b><div className="item-sku">{sub}</div></Link>;
  return (
    <>
      <PageHead title="Dashboard" />
      <Onboarding />
      <div className="stats">
        {stat("/invoices", "Outstanding", inr(d.outstandingPaise), `${d.outstandingCount} invoices, ${d.overdueCount} overdue`)}
        {stat("/pipeline", "Open pipeline", inr(d.pipelinePaise), `${d.openDeals} deals`)}
        {stat("/followups", "Follow-ups", d.followupsDue, "due within 7 days")}
        {stat("/customers", "Customers", d.customers, "total")}
      </div>
      <div className="panel">
        {d.lowStock.length === 0 ? <div className="empty">No items are at or below their reorder level.</div> : (
          <table className="cards"><thead><tr><th>Low stock item</th><th>On hand</th><th>Reorder level</th></tr></thead>
            <tbody>{d.lowStock.map((i: Row) => <tr key={i.name}><td data-label="Item" className="item-name">{i.name}</td><td data-label="On hand" className="qty">{i.onHand} {i.unit}</td><td data-label="Reorder level" className="qty">{i.reorderLevel} {i.unit}</td></tr>)}</tbody></table>
        )}
      </div>
    </>
  );
}

export function Transactions() {
  const can = useCan();
  const [open, setOpen] = useState<Row | null>(null);
  const [version, setVersion] = useState(0);
  const act = useAction(() => setVersion((x) => x + 1));
  return (
    <>
      <PageHead title="Stock transactions">{can("stock:write") && <button className="btn-accent-sm" onClick={() => setOpen({ kind: "in" })}>+ New transaction</button>}</PageHead>
      <Err m={act.error} />
      <List path="stock/moves" version={version} emptyText="No stock movements yet." filters={[{ name: "kind", label: "Type", options: [["in", "Stock in"], ["out", "Stock out"], ["transfer", "Transfer"]] }]}
        onRow={can("stock:write") ? (r) => (r.sourceType ? undefined : setOpen(r)) : undefined}
        actions={can("stock:write") ? (r) => (r.sourceType ? <span className="item-sku">Edit from {r.sourceNumber ?? "its document"}</span> : (
          <>
            <button className="icon-btn" onClick={() => setOpen(r)}>Edit</button>
            <button className="icon-btn danger" onClick={() => act.run(() => remove(`stock/moves/${r._id}`), "Delete this transaction? The stock goes back to what it was before.")}>Delete</button>
          </>
        )) : undefined}
        columns={[
        { head: "Added on", cell: (r) => when(r.createdAt) }, { head: "Item", cell: (r) => r.itemName }, { head: "Type", cell: (r) => label(r.kind) }, { head: "By", cell: (r) => r.by ?? "—" },
        { head: "Warehouse", cell: (r) => (r.toWarehouseName ? `${r.warehouseName} → ${r.toWarehouseName}` : r.warehouseName) },
        { head: "Quantity", cell: (r) => <span className="qty">{r.toWarehouseName ? Math.abs(r.qty) : r.qty}</span> }, { head: "Note", cell: (r) => r.note }, { head: "Document", cell: (r) => r.sourceNumber ?? "—" }, { head: "By", cell: (r) => r.by },
      ]} />
      {open && <FormModal draft={open._id ? undefined : "add:stock-move"} title={open._id ? "Edit stock transaction" : "Stock transaction"} initial={open._id ? { kind: open.kind, itemId: open.itemId, warehouseId: open.warehouseId, toWarehouseId: open.toWarehouseId ?? "", qty: Math.abs(open.qty), note: open.note ?? "" } : open} onClose={() => setOpen(null)} fields={[
        { name: "kind", label: "Type", options: [["in", "Stock in"], ["out", "Stock out"], ["transfer", "Transfer"]], required: true },
        { name: "itemId", label: "Item", from: "items", required: true }, { name: "warehouseId", label: "Warehouse", from: "warehouses", required: true },
        { name: "toWarehouseId", label: "To warehouse", from: "warehouses", showWhen: (v) => v.kind === "transfer" }, { name: "qty", label: "Quantity", type: "number", required: true }, { name: "note", label: "Note" },
      ]} onSubmit={async (v) => { await api(open._id ? `stock/moves/${open._id}` : "stock/moves", open._id ? "PUT" : "POST", v); setVersion((x) => x + 1); }} />}
    </>
  );
}

export function Users() {
  const can = useCan();
  const me = useMe();
  const [edit, setEdit] = useState<Row | null>(null);
  const [version, setVersion] = useState(0);
  const done = () => setVersion((v) => v + 1);
  const act = useAction(done);
  return (
    <>
      <PageHead title="Users">{can("users:write") && <button className="btn-accent-sm" onClick={() => setEdit({})}>+ Add user</button>}</PageHead>
      <Err m={act.error} />
      <List path="users" search="Search by name or email" version={version} columns={[
        { head: "Name", sort: "name", cell: (r) => <><div className="item-name">{r.name}</div><div className="item-sku">{[r.username, r.email].filter(Boolean).join(" · ")}</div></> },
        { head: "Role", sort: "role", cell: (r) => label(r.role) }, { head: "Two-factor", cell: (r) => (r.totpEnabled ? "On" : "Off") },
        { head: "Status", cell: (r) => <Stamp s={r.active ? "active" : "inactive"} /> },
      ]} actions={can("users:write") ? (r) => <>
        <button className="icon-btn" onClick={() => setEdit(r)}>Edit</button>
        {r.id !== me.user.id && <>
          <button className="icon-btn" onClick={() => act.run(() => api(`users/${r.id}`, "PATCH", { active: !r.active }), r.active ? `Deactivate ${r.name}? They are signed out at once.` : undefined)}>{r.active ? "Deactivate" : "Activate"}</button>
          {r.totpEnabled && <button className="icon-btn" onClick={() => act.run(() => api(`users/${r.id}`, "PATCH", { resetTwoFactor: true }), `Reset two-factor sign-in for ${r.name}?`)}>Reset 2FA</button>}
          <button className="icon-btn danger" onClick={() => act.run(() => remove(`users/${r.id}`), `Delete ${r.name}? This cannot be undone.`)}>Delete</button>
        </>}
      </> : undefined} />
      {edit && <FormModal draft={edit.id ? undefined : "add:user"} title={edit.id ? "Edit user" : "Add user"} onClose={() => setEdit(null)} initial={edit.id ? { name: edit.name, role: edit.role } : {}}
        fields={edit.id ? [{ name: "name", label: "Name", required: true }, { name: "role", label: "Role", options: ROLES, required: true }, pw(false)]
          : [{ name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "username", label: "Username (optional)", hint: "Can be used to sign in instead of email" }, { name: "role", label: "Role", options: ROLES, required: true }, pw(true)]}
        onSubmit={async (v) => { const { password, ...rest } = v; await api(edit.id ? `users/${edit.id}` : "users", edit.id ? "PATCH" : "POST", password ? v : rest); done(); }} />}
    </>
  );
}

export function Roles() {
  const can = useCan();
  const { data, error, reload } = useLoad<{ grantable: string[]; roles: Row[] }>("roles");
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState("");
  const act = useAction(reload);
  useEffect(() => { if (data) setDraft(Object.fromEntries(data.roles.map((r) => [r.role, r.permissions]))); }, [data]);
  if (!data) return error ? <Err m={error} /> : <Loading />;
  const names: Record<string, string> = { crm: "Customers & pipeline", sales: "Sales documents", payments: "Payments", purchase: "Purchasing", stock: "Stock", users: "Users", audit: "Audit log" };
  const text = (p: string) => { const [a, b] = p.split(":"); return `${names[a] ?? label(a)}: ${b === "read" ? "view" : "change"}`; };
  const toggle = (role: string, p: string, on: boolean) => { setSaved(""); setDraft((d) => ({ ...d, [role]: on ? [...d[role], p] : d[role].filter((x) => x !== p && !(p.endsWith(":read") && x.startsWith(p.split(":")[0]) ) && !(p === "sales:read" && x === "payments:write")) })); };
  return (
    <>
      <PageHead eyebrow={saved || "Choose what each role can do. Super admin always has full access."} title="Roles & permissions" />
      <Err m={act.error} />
      <div className="panel"><table className="matrix">
        <thead><tr><th>Permission</th>{data.roles.map((r) => <th key={r.role}>{label(r.role)}</th>)}</tr></thead>
        <tbody>
          {data.grantable.map((p) => <tr key={p}><td>{text(p)}</td>{data.roles.map((r) => <td key={r.role}><input type="checkbox" aria-label={`${label(r.role)} ${text(p)}`} checked={draft[r.role]?.includes(p) ?? false} disabled={!r.editable || !can("users:write")} onChange={(e) => toggle(r.role, p, e.target.checked)} /></td>)}</tr>)}
          {can("users:write") && <tr><td />{data.roles.map((r) => <td key={r.role}>{r.editable && <div className="row-actions" style={{ justifyContent: "flex-start" }}>
            <button className="icon-btn" disabled={act.busy} aria-label={`Save ${label(r.role)}`} onClick={() => act.run(async () => { await api(`roles/${r.role}`, "PUT", { permissions: draft[r.role].filter((p) => data.grantable.includes(p)) }); setSaved(`${label(r.role)} saved`); })}>Save</button>
            {r.customised && <button className="icon-btn" disabled={act.busy} onClick={() => act.run(async () => { await remove(`roles/${r.role}`); setSaved(`${label(r.role)} reset to default`); })}>Reset</button>}
          </div>}</td>)}</tr>}
        </tbody>
      </table></div>
    </>
  );
}

const companyFields: Field[] = [
  { name: "name", label: "Company name", required: true }, { name: "tagline", label: "Tagline under the logo" },
  { name: "address", label: "Address (one line per row)", type: "textarea" }, { name: "city", label: "City" }, stateField,
  { name: "gstin", label: "GSTIN" }, { name: "msme", label: "MSME / Udyam number" },
  { name: "phone", label: "Phone", type: "tel" }, { name: "email", label: "Email", type: "email" }, { name: "contactName", label: "Contact shown on documents" },
  { name: "bankName", label: "Bank name" }, { name: "bankAccountName", label: "Account name" }, { name: "bankAccountNumber", label: "Account number" }, { name: "bankIfsc", label: "IFSC code" },
  { name: "terms", label: "Default terms (one per line, like Payments: 100% advance)", type: "textarea" },
  { name: "closing", label: "Closing note", type: "textarea" }, { name: "signatory", label: "Signed as" },
  { name: "taxRates", label: "GST rates (comma separated)", required: true },
];

export function Company() {
  const can = useCan();
  const { data, error, reload } = useLoad<Row>("company");
  const [v, setV] = useState<Row | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");
  const [pictures, setPictures] = useState(0);
  const act = useAction();
  useEffect(() => { if (data) setV({ ...data, taxRates: data.taxRates.join(", ") }); }, [data]);
  if (!v) return error ? <Err m={error} /> : <Loading />;
  const fetchGst = () => act.run(async () => {
    const out = await gstFill()(v);
    setSaved(out.note);
    setV((o) => ({ ...o, ...Object.fromEntries(Object.entries(out.values).filter(([k]) => companyFields.some((f) => f.name === k))) }));
  });
  const save = () => act.run(async () => {
    setErrors({}); setSaved("");
    const body = Object.fromEntries(companyFields.map((f) => [f.name, f.name === "taxRates" ? String(v.taxRates).split(",").map((x) => Number(x.trim())) : v[f.name] ?? ""]));
    try { await api("company", "PATCH", body); setSaved("Saved"); reload(); dispatchEvent(new Event("chetak:company")); } catch (e) { setErrors(fieldErrors(e)); throw e; }
  });
  const upload = (kind: "logo" | "footer", picked?: File) => picked && act.run(async () => {
    let file: File = picked;
    // big pictures are scaled down in the browser so any logo file can be chosen
    if (file.size > 110_000) {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 800 / bmp.width), cv = document.createElement("canvas");
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", 0.88));
      if (!blob) throw new Error("This picture could not be read");
      file = new File([blob], "logo.jpg", { type: "image/jpeg" });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = ""; for (const b of bytes) bin += String.fromCharCode(b);
    await api(`company/${kind}`, "POST", { data: btoa(bin) });
    reload(); setPictures((x) => x + 1);
  });
  return (
    <>
      <PageHead eyebrow={saved} title="Company profile" />
      <Err m={act.error} />
      <div className="profile-card" style={{ maxWidth: 640 }}>
        {([["logo", "Logo", data?.hasLogo], ["footer", "Footer strip (brand logos)", data?.hasFooter]] as const).map(([kind, name, has]) => <div key={kind} className="field">
          <label htmlFor={kind}>{name}: PNG or JPEG, under 130 KB</label>
          {has && <img src={`/api/v1/company/${kind}?v=${pictures}`} alt={name} style={{ maxHeight: 60, maxWidth: "100%", marginBottom: 8, display: "block" }} />}
          {can("company:write") && <input id={kind} type="file" accept="image/png,image/jpeg" onChange={(e) => upload(kind, e.target.files?.[0])} />}
        </div>)}
        {companyFields.map((f) => <div key={f.name}><Input f={f} value={v[f.name]} error={errors[f.name]} onChange={(x) => { setSaved(""); setV({ ...v, [f.name]: x, ...(f.name === "gstin" ? stateFromGstin(x, companyFields) : {}) }); }} />{f.name === "gstin" && can("company:write") && <div style={{ margin: "-6px 0 14px" }}><button type="button" className="btn-secondary" disabled={act.busy || !v.gstin} onClick={fetchGst}>Fetch GST details</button></div>}</div>)}
        {can("company:write") && <button className="btn-accent-sm" disabled={act.busy} onClick={save}>Save</button>}
      </div>
    </>
  );
}

export function Audit() {
  return (
    <>
      <PageHead title="Audit log" />
      <List path="audit" columns={[
        { head: "When", cell: (r) => new Date(r.at).toLocaleString("en-IN") }, { head: "Who", cell: (r) => r.userEmail ?? "—" },
        { head: "Action", cell: (r) => label(r.action) }, { head: "Record", cell: (r) => <span className="item-sku">{r.entity} {r.entityId?.slice(-8)}</span> }, { head: "IP", cell: (r) => r.ip },
      ]} />
    </>
  );
}

export function Platform() {
  const { data, error, reload } = useLoad<{ items: Row[] }>("platform/tenants");
  const [open, setOpen] = useState(false);
  const act = useAction(reload);
  return (
    <>
      <PageHead eyebrow="Developer" title="Companies"><button className="btn-accent-sm" onClick={() => setOpen(true)}>+ Add company</button></PageHead>
      <Err m={error || act.error} />
      <div className="panel">{!data ? <Loading /> : !data.items.length ? <div className="empty">No companies yet.</div> : (
        <table className="cards"><thead><tr><th>Company</th><th>GSTIN</th><th>Users</th><th>Status</th><th /></tr></thead>
          <tbody>{data.items.map((t) => <tr key={t.id}><td data-label="Company" className="item-name">{t.name}</td><td data-label="GSTIN">{t.gstin || "—"}</td><td data-label="Users">{t.users}</td><td data-label="Status"><Stamp s={t.status} /></td>
            <td className="actions"><div className="row-actions"><button className="icon-btn" onClick={() => act.run(() => api(`platform/tenants/${t.id}`, "PATCH", { status: t.status === "active" ? "suspended" : "active" }), t.status === "active" ? `Suspend ${t.name}? All its users lose access.` : undefined)}>{t.status === "active" ? "Suspend" : "Reactivate"}</button></div></td></tr>)}</tbody></table>
      )}</div>
      {open && <FormModal draft="add:company" title="Add company" initial={{}} onClose={() => setOpen(false)} fields={[
        { name: "name", label: "Company name", required: true }, stateField, { name: "gstin", label: "GSTIN", fill: gstFill() }, { name: "address", label: "Address", type: "textarea" },
        { name: "adminName", label: "Super admin name", required: true }, { name: "adminEmail", label: "Super admin email", type: "email", required: true }, { ...pw(true), name: "adminPassword" },
      ]} onSubmit={async (v) => { await api("platform/tenants", "POST", v); reload(); }} />}
    </>
  );
}

export function Security() {
  const me = useMe();
  const [setup, setSetup] = useState<Row | null>(null);
  const [code, setCode] = useState("");
  const [changing, setChanging] = useState(false);
  const [done, setDone] = useState("");
  const act = useAction();
  return (
    <>
      <PageHead eyebrow={me.user.email ?? me.user.username} title="Security" />
      <Err m={act.error} />
      <div className="profile-card" style={{ maxWidth: 440, marginBottom: 14 }}>
        <div className="section-title">Two-factor sign-in</div>
        {me.user.totpEnabled ? <Stamp s="active" /> : <>
          <div className="followup-note" style={{ marginBottom: 10 }}>{me.mfaPending ? "Your role requires this before you can continue." : "Add a second step with an authenticator app."}</div>
          {!setup ? <button className="btn-accent-sm" onClick={() => act.run(async () => setSetup(await api("auth/2fa/setup", "POST", {})))}>Set up</button> : (
            <form onSubmit={(e) => { e.preventDefault(); act.run(async () => { await api("auth/2fa/verify", "POST", { code }); setSetup(null); dispatchEvent(new Event("chetak:me")); }); }}>
              <ol className="steps-list"><li>Install Google Authenticator or Microsoft Authenticator.</li><li>On this phone tap “Open authenticator app”. On a computer, scan the code with your phone.</li><li>Type the 6 digit code the app shows.</li></ol>
              <img className="qr" src={setup.qr} alt="QR code for your authenticator app" />
              <div className="stack-actions">
                <a className="btn-secondary" href={setup.uri}>Open authenticator app</a>
                <button type="button" className="btn-secondary" onClick={() => navigator.clipboard.writeText(setup.secret).then(() => toast("Key copied"), () => toast("Press and hold the key to copy it", true))}>Copy key</button>
              </div>
              <div className="item-sku" style={{ wordBreak: "break-all", marginBottom: 12 }}>Key: <span data-testid="secret">{setup.secret}</span></div>
              <Input f={{ name: "code", label: "6 digit code", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 }} value={code} onChange={setCode} />
              <button className="btn-accent-sm">Turn on</button>
            </form>
          )}
        </>}
      </div>
      <div className="profile-card" style={{ maxWidth: 440 }}>
        <div className="section-title">Password {done && <span className="contact-role">{done}</span>}</div>
        <button className="btn-secondary" onClick={() => setChanging(true)}>Change password</button>
      </div>
      {changing && <FormModal title="Change password" initial={{}} onClose={() => setChanging(false)} fields={[{ name: "current", label: "Current password", type: "password", required: true }, { ...pw(true), name: "next", label: "New password" }]}
        onSubmit={async (v) => { await api("auth/password", "POST", v); setDone("Changed. Other devices were signed out."); }} />}
    </>
  );
}
