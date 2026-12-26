"use client";
import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, Search, X } from "lucide-react";
import { api, ApiError, Row, today, useLoad } from "./lib";
import { ask, toast } from "./feedback";
import { SearchSelect } from "./select";
import { STATES } from "../lib/states";

export interface Field {
  name: string; label: string; autoComplete?: string; inputMode?: "numeric" | "decimal" | "text"; maxLength?: number;
  type?: "text" | "email" | "tel" | "number" | "password" | "date" | "time" | "textarea" | "select" | "checkbox";
  options?: [string, string][];
  /** load options from this API list */
  from?: string;
  required?: boolean; hint?: string;
  /** shown only when adding a new record */
  addOnly?: boolean;
  /** adds a button that fills other fields from this one */
  /** show this field only while the other values allow it */
  showWhen?: (values: Row) => boolean;
  fill?: (values: Row) => Promise<{ values: Row; note: string }>;
}

export const STATE_OPTIONS: [string, string][] = Object.entries(STATES).map(([code, [name]]) => [code, `${name} (${code})`] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
export const stateField: Field = { name: "stateCode", label: "State", options: STATE_OPTIONS, required: true };

export function PageHead({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  return <div className="page-head"><div><div className="page-eyebrow">{eyebrow}</div><h1 className="page-title">{title}</h1></div><div className="head-actions">{children}</div></div>;
}
export const Err = ({ m }: { m: string }) => (m ? <div className="error" role="alert">{m}</div> : null);
export const Loading = () => <div aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}</div>;

export function Input({ f, value, onChange, error, list }: { f: Field; value: any; onChange: (v: any) => void; error?: string; list?: string }) {
  const common = { id: `f-${f.name}`, value: value ?? "", required: f.required, onChange: (e: any) => onChange(e.target.value) };
  return (
    <div className="field">
      <label htmlFor={common.id}>{f.label}{f.required ? " *" : ""}</label>
      {f.type === "textarea" ? <textarea {...common} />
        : f.type === "checkbox" ? <input id={common.id} type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
        : f.from ? <SearchSelect id={common.id} from={f.from} value={value ?? ""} onChange={onChange} />
        : f.options ? <select {...common}><option value="">Select…</option>{f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        : <input {...common} list={list} type={f.type ?? "text"} step={f.type === "number" ? "any" : undefined} min={f.type === "number" ? 0 : undefined} inputMode={f.inputMode ?? (f.type === "number" ? "decimal" : undefined)} maxLength={f.maxLength} autoComplete={f.autoComplete ?? (f.type === "password" ? "new-password" : "off")}
          autoCapitalize={f.autoComplete ? "none" : undefined} autoCorrect={f.autoComplete ? "off" : undefined} />}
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

/** The first two digits of a GSTIN are the state code. */
export const stateFromGstin = (gstin: string, fields: Field[]) => (fields.some((f) => f.name === "stateCode") && STATES[gstin.slice(0, 2)] ? { stateCode: gstin.slice(0, 2) } : {});

export function fieldErrors(e: unknown): Record<string, string> {
  const d = e instanceof ApiError && Array.isArray(e.details) ? e.details : [];
  return Object.fromEntries(d.map((x: Row) => [x.field, x.message]));
}

/** Unsaved entries of "add" forms survive closing and reopening the popup (and a page reload in the same tab). */
const drafts = new Map<string, Row>();
const readDraft = (key?: string): Row | null => {
  if (!key) return null;
  if (drafts.has(key)) return drafts.get(key)!;
  try { const t = sessionStorage.getItem(`chetak:draft:${key}`); return t ? JSON.parse(t) : null; } catch { return null; }
};
const writeDraft = (key: string | undefined, fields: Field[], v: Row) => {
  if (!key) return;
  const keep = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== "" && x != null && fields.find((f) => f.name === k)?.type !== "password"));
  if (!Object.keys(keep).length) return dropDraft(key);
  drafts.set(key, keep);
  try { sessionStorage.setItem(`chetak:draft:${key}`, JSON.stringify(keep)); } catch { /* storage full or blocked */ }
};
const dropDraft = (key?: string) => { if (!key) return; drafts.delete(key); try { sessionStorage.removeItem(`chetak:draft:${key}`); } catch { /* ignore */ } };

export function FormModal({ title, fields, initial, onClose, onSubmit, submit = "Save", draft }: {
  title: string; fields: Field[]; initial: Row; onClose: () => void; onSubmit: (values: Row) => Promise<unknown>; submit?: string;
  /** give an "add" form a name to keep what was typed when the popup is closed and reopened */
  draft?: string;
}) {
  const saved = useRef(readDraft(draft)).current;
  const [restored, setRestored] = useState(!!saved);
  const [v, setV] = useState<Row>(saved ? { ...initial, ...saved } : initial);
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
  const shown = fields.filter((f) => !f.showWhen || f.showWhen(v));
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) body.current?.querySelector(".error")?.scrollIntoView({ block: "nearest" }); }, [error]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(""); setErrors({});
    try {
      const out: Row = {};
      for (const f of shown) {
        const x = v[f.name];
        out[f.name] = f.type === "number" ? Number(x || 0) : f.type === "checkbox" ? !!x : x ?? "";
      }
      await onSubmit(out);
      toast("Saved");
      dropDraft(draft);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError((err as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={save} noValidate>
        <div className={`modal-body form-grid cols-${shown.length >= 7 ? 3 : shown.length >= 3 ? 2 : 1}`} ref={body}>
          {restored && <div className="draft-note" role="status">Your unsaved entries were restored. <button type="button" className="linklike" onClick={() => { dropDraft(draft); setV(initial); setRestored(false); }}>Start fresh</button></div>}
          <Err m={error} />
          {shown.map((f) => {
            const input = <Input f={f} value={v[f.name]} error={errors[f.name]} onChange={(x) => setV((o) => { const n = { ...o, [f.name]: x, ...(f.name === "gstin" ? stateFromGstin(x, fields) : {}) }; writeDraft(draft, fields, n); return n; })} />;
            return f.fill
              ? <div key={f.name} className="ff-wide">
                  <div className="gst-row">{input}<button type="button" className="btn-accent-sm gst-fetch" disabled={busy || !v[f.name]} onClick={() => fillFrom(f)}>{busy ? "Fetching…" : "Fetch details"}</button></div>
                  {note && <div className="field-hint gst-note" role="status">{note}</div>}
                </div>
              : <div key={f.name} className={f.type === "textarea" ? "ff-wide" : undefined}>{input}</div>;
          })}
        </div>
        <div className="modal-foot"><button type="button" className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-accent-sm" disabled={busy}>{busy ? "Saving…" : submit}</button></div>
      </form>
    </Modal>
  );
}

/** Run an action with an optional confirmation popup, reporting the outcome. */
export function useAction(after?: () => void) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>, confirmText?: string) {
    if (confirmText && !(await ask(confirmText))) return;
    setError(""); setBusy(true);
    try { const out = await fn(); toast(typeof out === "string" ? out : "Done"); after?.(); } catch (e) { setError((e as Error).message); toast((e as Error).message, true); } finally { setBusy(false); }
  }
  return { run, error, busy };
}
export const remove = (path: string) => api(path, "DELETE");

export interface Column { head: string; sort?: string; cell: (r: Row) => React.ReactNode }
export interface FilterDef { name: string; label: string; options?: [string, string][]; from?: string }

const RANGES: [string, string][] = [["today", "Today"], ["week", "This week"], ["month", "This month"], ["year", "This financial year"], ["custom", "Custom range"]];
/** Turns a named range into from and to dates (YYYY-MM-DD, India time). */
function rangeDates(f: Record<string, string>): Record<string, string> {
  const now = today(), d = new Date(`${now}T00:00:00Z`), iso = (x: Date) => x.toISOString().slice(0, 10);
  if (f.range === "today") return { from: now, to: now };
  if (f.range === "week") return { from: iso(new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5)), to: now };
  if (f.range === "month") return { from: `${now.slice(0, 7)}-01`, to: now };
  if (f.range === "year") return { from: `${d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1}-04-01`, to: now };
  if (f.range === "custom") return Object.fromEntries(Object.entries({ from: f.from, to: f.to }).filter(([, v]) => v)) as Record<string, string>;
  return {};
}

function FilterControl({ f, value, onChange }: { f: FilterDef; value: string; onChange: (v: string) => void }) {
  return (
    <div className="filter"><span>{f.label}</span>
      {f.from ? <SearchSelect from={f.from} value={value} onChange={onChange} placeholder="All" label={f.label} />
        : <select className="select" aria-label={f.label} value={value} onChange={(e) => onChange(e.target.value)}><option value="">All</option>{f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
    </div>
  );
}

function Pager({ total, page, size, onPage, onSize }: { total: number; page: number; size: number; onPage: (p: number) => void; onSize: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  const nums = Array.from({ length: Math.min(5, pages) }, (_, i) => first + i);
  const btn = (n: number) => <button key={n} className={`page-btn ${n === page ? "on" : ""}`} aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)}>{n}</button>;
  return (
    <div className="pager">
      <span>Page {page} of {pages} ({total} {total === 1 ? "item" : "items"})</span>
      <label>Items per page <select className="select" value={size} onChange={(e) => onSize(Number(e.target.value))}>{[5, 10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
      {pages > 1 && <div className="pages">
        <button className="page-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        {first > 1 && <>{btn(1)}{first > 2 && <i>…</i>}</>}
        {nums.map(btn)}
        {first + 4 < pages && <>{first + 5 < pages && <i>…</i>}{btn(pages)}</>}
        <button className="page-btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>}
    </div>
  );
}

/** Server-side searched, filtered, sorted and paged table. */
export function List({ path, columns, filters = [], search, onRow, actions, version = 0, emptyText, dates }: {
  path: string; columns: Column[]; filters?: FilterDef[]; search?: string; version?: number; emptyText?: string; dates?: string;
  onRow?: (r: Row) => void; actions?: (r: Row) => React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [sort, setSort] = useState("-createdAt");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [applied, setApplied] = useState<Record<string, string>>({});
  const [sheet, setSheet] = useState(false);
  useEffect(() => { const t = setTimeout(() => { setTerm(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const { range, from, to, ...plain } = applied;
  const params = new URLSearchParams({ page: String(page), limit: String(size), sort, ...(term ? { q: term } : {}), ...Object.fromEntries(Object.entries(plain).filter(([, v]) => v)), ...rangeDates(applied) });
  const { data, error } = useLoad<{ items: Row[]; total: number; limit: number }>(`${path}${path.includes("?") ? "&" : "?"}${params}&v=${version}`);
  // deleting the last row of the last page steps back one page
  useEffect(() => { if (data && !data.items.length && page > 1) setPage(page - 1); }, [data, page]);
  const count = Object.entries(applied).filter(([k, v]) => v && k !== "from" && k !== "to").length;
  const set = (name: string, v: string) => setDraft((o) => ({ ...o, [name]: v }));
  const apply = () => { setApplied(draft); setPage(1); setSheet(false); };
  const reset = () => { setDraft({}); setApplied({}); setPage(1); setSheet(false); };
  const hasFilters = filters.length > 0 || !!dates;
  return (
    <>
      {(search || hasFilters) && (
        <div className="filters-bar">
          {search && <div className="search-input"><Search size={15} /><input aria-label="Search" placeholder={search} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
          {hasFilters && <button type="button" className="btn-secondary filter-toggle" onClick={() => setSheet(true)}><SlidersHorizontal size={15} /> Filter{count > 0 && <b className="badge">{count}</b>}</button>}
          {hasFilters && <div className={`filter-set ${sheet ? "open" : ""}`}>
            <div className="filter-sheet-head"><b>Filters</b><button type="button" className="modal-close" aria-label="Close filters" onClick={() => setSheet(false)}><X size={17} /></button></div>
            {filters.map((x) => <FilterControl key={x.name} f={x} value={draft[x.name] ?? ""} onChange={(v) => set(x.name, v)} />)}
            {dates && <FilterControl f={{ name: "range", label: dates, options: RANGES }} value={draft.range ?? ""} onChange={(v) => set("range", v)} />}
            {draft.range === "custom" && (["from", "to"] as const).map((k) => <div key={k} className="filter"><span>{k === "from" ? "From" : "To"}</span><input type="date" className="select" aria-label={k === "from" ? "From date" : "To date"} value={draft[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></div>)}
            <div className="filter-actions">
              <button type="button" className="btn-accent-sm" onClick={apply}>Apply filters</button>
              {(count > 0 || Object.values(draft).some(Boolean)) && <button type="button" className="btn-reset" onClick={reset}>Reset</button>}
            </div>
          </div>}
        </div>
      )}
      <Err m={error} />
      <div className="panel">
        {!data ? (error ? null : <Loading />) : data.items.length === 0 ? <div className="empty">{term || count ? "Nothing matches. Try clearing the search or filters." : emptyText ?? "Nothing here yet."}</div> : (
          <table className="cards">
            <thead><tr>
              {columns.map((c) => <th key={c.head} className={c.sort ? "" : "plain"}>{c.sort ? <button className="sort" onClick={() => setSort(sort === c.sort ? `-${c.sort}` : c.sort!)}>{c.head} {sort === c.sort ? "▲" : sort === `-${c.sort}` ? "▼" : "↕"}</button> : c.head}</th>)}
              {actions && <th className="plain" />}
            </tr></thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r._id ?? r.id} className={onRow ? "click" : ""} onClick={() => onRow?.(r)}>
                  {columns.map((c) => <td key={c.head} data-label={c.head}>{c.cell(r)}</td>)}
                  {actions && <td className="actions" onClick={(e) => e.stopPropagation()}><div className="row-actions">{actions(r)}</div></td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {data && data.total > 0 && <Pager total={data.total} page={page} size={size} onPage={setPage} onSize={(n) => { setSize(n); setPage(1); }} />}
    </>
  );
}
