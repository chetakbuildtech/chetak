"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { Row, useLoad, useCan } from "./lib";

/** A drop-down that searches the server, so lists longer than one page stay usable. */
/** crm.tsx registers how to render a quick "add new" popup for a list, so dropdowns can create records on the spot */
export const quickAdd: { can: (resource: string, allowed: (perm: string) => boolean) => boolean; render: (resource: string, name: string, onSaved: (r: Row) => void, onClose: () => void) => React.ReactNode } = { can: () => false, render: () => null };

export function SearchSelect({ id, from, value, onChange, placeholder = "Select…", label }: { id?: string; from: string; value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [picked, setPicked] = useState<[string, string] | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const allowed = useCan();
  const resource = from.split("?")[0];
  const canAdd = quickAdd.can(resource, allowed);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 200); return () => clearTimeout(t); }, [q]);
  const join = from.includes("?") ? "&" : "?";
  const remote = useLoad<{ items: Row[] }>(`${from}${join}limit=100&sort=name${term ? `&q=${encodeURIComponent(term)}` : ""}`);
  const all = (remote.data?.items ?? []).map((r): [string, string] => [r._id ?? r.id, r.name ?? r.title]);
  const options = q ? all.filter(([, l]) => l.toLowerCase().includes(q.trim().toLowerCase())) : all;
  const known = all.find(([v]) => v === value) ?? (picked?.[0] === value ? picked : null);
  // a saved value that is not among the first results
  const one = useLoad<Row>(value && remote.data && !known ? `${from.split("?")[0]}/${value}` : null);
  const shown = known?.[1] ?? one.data?.name ?? one.data?.title ?? "";
  useEffect(() => {
    if (!open) return setQ("");
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, [open]);
  const choose = (o: [string, string] | null) => { setPicked(o); onChange(o?.[0] ?? ""); setOpen(false); };
  return (
    <div className="combo" ref={box} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" id={id} className="combo-button" aria-haspopup="listbox" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        <span className={value ? "" : "placeholder"}>{value ? shown || "…" : placeholder}</span><ChevronDown size={15} />
      </button>
      {open && (
        <div className="combo-pop">
          <input autoFocus aria-label="Type to search" placeholder="Type to search…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (options[0]) choose(options[0]); } }} />
          <ul role="listbox">
            <li role="option" aria-selected={!value} onClick={() => choose(null)} className="placeholder">{placeholder}</li>
            {options.map((o) => <li key={o[0]} role="option" aria-selected={o[0] === value} onClick={() => choose(o)}>{o[1]}{o[0] === value && <Check size={14} />}</li>)}
            {!options.length && <li className="placeholder">{remote.data ? "No match" : "Loading…"}</li>}
          </ul>
          {canAdd && <button type="button" className="combo-add" onClick={() => { setAdding(q.trim()); setOpen(false); }}>+ Add {q.trim() ? `“${q.trim()}”` : "new"}</button>}
        </div>
      )}
      {adding !== null && createPortal(
        <div onSubmit={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          {quickAdd.render(resource, adding, (r) => { choose([r._id ?? r.id, r.name ?? r.title]); remote.reload(); setAdding(null); }, () => setAdding(null))}
        </div>, document.body)}
    </div>
  );
}
