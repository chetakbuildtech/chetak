"use client";
import { useEffect, useState } from "react";
import { api, ApiError, Row, useLoad } from "./lib";

export interface Field {
  name: string; label: string;
  type?: "text" | "email" | "tel" | "number" | "password" | "date" | "time" | "textarea" | "select" | "checkbox";
  options?: [string, string][];
  /** load options from this API list */
  from?: string;
  required?: boolean; hint?: string;
  /** adds a button that fills other fields from this one */
  fill?: (values: Row) => Promise<{ values: Row; note: string }>;
}

export function PageHead({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return <div className="page-head"><div><div className="page-eyebrow">{eyebrow}</div><h1 className="page-title">{title}</h1></div><div className="head-actions">{children}</div></div>;
}
export const Err = ({ m }: { m: string }) => (m ? <div className="error" role="alert">{m}</div> : null);
export const Loading = () => <div aria-label="Loading">{[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}</div>;

export function Input({ f, value, onChange, error }: { f: Field; value: any; onChange: (v: any) => void; error?: string }) {
  const remote = useLoad<{ items: Row[] }>(f.from ? `${f.from}${f.from.includes("?") ? "&" : "?"}limit=100&sort=name` : null);
  const options = f.from ? (remote.data?.items ?? []).map((r): [string, string] => [r._id ?? r.id, r.name ?? r.title]) : f.options;
  const common = { id: `f-${f.name}`, value: value ?? "", required: f.required, onChange: (e: any) => onChange(e.target.value) };
  return (
    <div className="field">
      <label htmlFor={common.id}>{f.label}{f.required ? " *" : ""}</label>
      {f.type === "textarea" ? <textarea {...common} />
        : f.type === "checkbox" ? <input id={common.id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        : options || f.from ? <select {...common}><option value="">Select…</option>{options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        : <input {...common} type={f.type ?? "text"} step={f.type === "number" ? "any" : undefined} min={f.type === "number" ? 0 : undefined} autoComplete={f.type === "password" ? "new-password" : "off"} />}
      {f.hint && <div className="field-hint">{f.hint}</div>}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="overlay"><div className="modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head"><div className="modal-title">{title}</div><button type="button" className="modal-close" aria-label="Close" onClick={onClose}>✕</button></div>
      {children}
    </div></div>
  );
}

export function fieldErrors(e: unknown): Record<string, string> {
  const d = e instanceof ApiError && Array.isArray(e.details) ? e.details : [];
  return Object.fromEntries(d.map((x: Row) => [x.field, x.message]));
}

export function FormModal({ title, fields, initial, onClose, onSubmit, submit = "Save" }: {
  title: string; fields: Field[]; initial: Row; onClose: () => void; onSubmit: (values: Row) => Promise<unknown>; submit?: string;
}) {
  const [v, setV] = useState<Row>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function fillFrom(f: Field) {
    setBusy(true); setError(""); setNote("");
    try {
      const out = await f.fill!(v);
      // only fields this form has, so nothing unexpected is submitted
      setV((o) => ({ ...o, ...Object.fromEntries(Object.entries(out.values).filter(([k]) => fields.some((x) => x.name === k))) }));
      setNote(out.note);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setErrors({});
    try {
      const out: Row = {};
      for (const f of fields) {
        const x = v[f.name];
        out[f.name] = f.type === "number" ? Number(x || 0) : f.type === "checkbox" ? !!x : x ?? "";
      }
      await onSubmit(out);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError((err as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <div className="modal-body">
          <Err m={error} />
          {fields.map((f) => <div key={f.name}>
            <Input f={f} value={v[f.name]} error={errors[f.name]} onChange={(x) => setV((o) => ({ ...o, [f.name]: x }))} />
            {f.fill && <div style={{ margin: "-6px 0 14px" }}><button type="button" className="btn-secondary" disabled={busy || !v[f.name]} onClick={() => fillFrom(f)}>Fetch GST details</button>{note && <div className="field-hint" role="status">{note}</div>}</div>}
          </div>)}
        </div>
        <div className="modal-foot"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-accent-sm" disabled={busy}>{busy ? "Saving…" : submit}</button></div>
      </form>
    </Modal>
  );
}

/** Run an action with an optional confirmation, showing any failure. */
export function useAction(after?: () => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, confirmText?: string) {
    if (confirmText && !confirm(confirmText)) return;
    setError(""); setBusy(true);
    try { await fn(); after?.(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return { run, error, busy };
}
export const remove = (path: string) => api(path, "DELETE");

export interface Column { head: string; sort?: string; cell: (r: Row) => React.ReactNode }
export interface FilterDef { name: string; label: string; options?: [string, string][]; from?: string }

function Filter({ f, value, onChange }: { f: FilterDef; value: string; onChange: (v: string) => void }) {
  const remote = useLoad<{ items: Row[] }>(f.from ?? null);
  const options = f.options ?? (remote.data?.items ?? []).map((r): [string, string] => [r._id ?? r.id, r.name]);
  return <select className="select" aria-label={f.label} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{f.label}: all</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
}

/** Server-side searched, filtered, sorted and paged table. */
export function List({ path, columns, filters = [], search, onRow, actions, version = 0, emptyText }: {
  path: string; columns: Column[]; filters?: FilterDef[]; search?: string; version?: number; emptyText?: string;
  onRow?: (r: Row) => void; actions?: (r: Row) => React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("-createdAt");
  const [f, setF] = useState<Record<string, string>>({});
  useEffect(() => { const t = setTimeout(() => { setTerm(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const params = new URLSearchParams({ page: String(page), sort, ...(term ? { q: term } : {}), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
  const { data, error } = useLoad<{ items: Row[]; total: number; limit: number }>(`${path}${path.includes("?") ? "&" : "?"}${params}&v=${version}`);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  return (
    <>
      {(search || filters.length > 0) && (
        <div className="filters-bar">
          {search && <div className="search-input"><span>⌕</span><input aria-label="Search" placeholder={search} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
          {filters.map((x) => <Filter key={x.name} f={x} value={f[x.name] ?? ""} onChange={(v) => { setF((o) => ({ ...o, [x.name]: v })); setPage(1); }} />)}
        </div>
      )}
      <Err m={error} />
      <div className="panel">
        {!data ? (error ? null : <Loading />) : data.items.length === 0 ? <div className="empty">{term || Object.values(f).some(Boolean) ? "Nothing matches. Try clearing the search or filters." : emptyText ?? "Nothing here yet."}</div> : (
          <table>
            <thead><tr>
              {columns.map((c) => <th key={c.head}>{c.sort ? <button style={{ all: "unset", cursor: "pointer" }} onClick={() => setSort(sort === c.sort ? `-${c.sort}` : c.sort!)}>{c.head} {sort === c.sort ? "▲" : sort === `-${c.sort}` ? "▼" : "↕"}</button> : c.head}</th>)}
              {actions && <th />}
            </tr></thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r._id ?? r.id} className={onRow ? "click" : ""} onClick={() => onRow?.(r)}>
                  {columns.map((c) => <td key={c.head}>{c.cell(r)}</td>)}
                  {actions && <td onClick={(e) => e.stopPropagation()}><div className="row-actions">{actions(r)}</div></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {data && (data.total > data.limit || page > 1) && <div className="pager">{data.total} records · page {page} of {pages}<button className="icon-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Prev</button><button className="icon-btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next →</button></div>}
    </>
  );
}
