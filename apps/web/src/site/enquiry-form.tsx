"use client";
import { useState } from "react";

export default function EnquiryForm({ kind, initial = "" }: { kind: "quote" | "contact"; initial?: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const quote = kind === "quote";
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true); setErr(""); setFields({});
    const f = new FormData(e.currentTarget);
    const body = Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v).trim()]));
    try {
      const r = await fetch("/api/v1/public/enquiries", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, kind }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setFields(Object.fromEntries((j.details ?? []).map((d: { field: string; message: string }) => [d.field, d.message])));
        throw new Error(r.status === 429 ? "Too many requests. Please try again in a few minutes." : j.error ?? "Could not send. Please try again.");
      }
      setDone(true);
    } catch (x) {
      setErr(x instanceof TypeError ? "No internet connection. Check your network and try again." : (x as Error).message);
    } finally { setBusy(false); }
  };
  if (done) return <div className="sx-thanks" role="status"><h3>Thank you</h3><p>We have received your {quote ? "request" : "message"} and will get back to you shortly.</p></div>;
  const field = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, area = false) => (
    <div className="sx-field">
      <label htmlFor={`e-${name}`}>{label}</label>
      {area ? <textarea id={`e-${name}`} name={name} defaultValue={name === "message" ? initial : undefined} rows={quote ? 6 : 5} maxLength={3000} required={props.required} placeholder={props.placeholder} />
        : <input id={`e-${name}`} name={name} maxLength={120} {...props} />}
      {fields[name] && <div className="sx-ferr">{fields[name]}</div>}
    </div>
  );
  return (
    <form className="sx-form" onSubmit={submit} noValidate={false}>
      <div className="sx-two">{field("name", "Your name *", { required: true, autoComplete: "name" })}{field("company", "Company", { autoComplete: "organization" })}</div>
      <div className="sx-two">{field("phone", "Phone", { type: "tel", autoComplete: "tel", inputMode: "tel" })}{field("email", "Email", { type: "email", autoComplete: "email" })}</div>
      {field("city", "City or project location", { autoComplete: "address-level2" })}
      {field("message", quote ? "Materials and quantities, or paste your BOQ *" : "How can we help?", { required: true, placeholder: quote ? "For example: 20 L integral waterproofing admixture x 40; 25 kg non-shrink grout x 100" : "" }, true)}
      <div className="sx-hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      {err && <div className="sx-err" role="alert">{err}</div>}
      <button className="sx-btn" disabled={busy}>{busy ? "Sending…" : quote ? "Send request" : "Send message"}</button>
      <p className="sx-note">Give a phone number or an email so we can reply.</p>
    </form>
  );
}
