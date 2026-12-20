"use client";
import { useEffect, useRef, useState } from "react";
import { api, Row, useCan, useLoad } from "./lib";
import { Err, Loading, PageHead, useAction } from "./components";

/** Scales a chosen photo down in the browser so it stays under the 130 KB upload limit. */
export async function shrink(file: File, maxSide = 1400): Promise<string> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k); canvas.height = Math.round(bmp.height * k);
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (let q = 0.85; q > 0.2; q -= 0.1) {
    const url = canvas.toDataURL("image/jpeg", q);
    if (url.length - 23 < 170_000) return url.split(",")[1];
  }
  throw new Error("That picture is too detailed to shrink. Try a smaller one.");
}

export function PictureButton({ product, onDone }: { product: Row; onDone: () => void }) {
  const act = useAction(onDone);
  const id = `pic-${product._id}`;
  return (
    <>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) act.run(async () => api(`webproducts/${product._id}/image`, "POST", { data: await shrink(f, 900) })); }} />
      <label htmlFor={id} className="icon-btn" role="button" tabIndex={0}>{product.image ? "Change picture" : "Add picture"}</label>
    </>
  );
}

type Pair = { title: string; text: string };
const blankPair: Pair = { title: "", text: "" };

function Text({ label, value, onChange, area, hint, type }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; hint?: string; type?: string }) {
  const id = `w-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {area ? <textarea id={id} value={value ?? ""} rows={4} onChange={(e) => onChange(e.target.value)} /> : <input id={id} type={type ?? "text"} value={value ?? ""} onChange={(e) => onChange(e.target.value)} autoComplete="off" />}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

function PairList({ title, hint, items, onChange, max, single }: { title: string; hint?: string; items: Row[]; onChange: (v: Row[]) => void; max: number; single?: [string, string] }) {
  const [a, b] = single ?? ["title", "text"];
  const labelA = single ? single[0] === "value" ? "Number" : "Name" : "Title", labelB = single ? "Label" : "Description";
  const set = (i: number, k: string, v: string) => onChange(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div className="field">
      <label>{title}</label>
      {hint && <div className="field-hint">{hint}</div>}
      {items.map((x, i) => (
        <div key={i} className="profile-card" style={{ margin: "8px 0", padding: 12 }}>
          <input aria-label={`${title} ${i + 1} ${labelA}`} placeholder={labelA} value={x[a] ?? ""} onChange={(e) => set(i, a, e.target.value)} style={{ marginBottom: 8 }} />
          {(single || true) && <textarea aria-label={`${title} ${i + 1} ${labelB}`} placeholder={labelB} rows={single ? 1 : 2} value={x[b] ?? ""} onChange={(e) => set(i, b, e.target.value)} />}
          <div className="row-actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
            <button type="button" className="icon-btn" disabled={i === 0} onClick={() => { const c = [...items]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; onChange(c); }}>Move up</button>
            <button type="button" className="icon-btn danger" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
      {items.length < max && <button type="button" className="btn-secondary" onClick={() => onChange([...items, single ? { [a]: "", [b]: "" } : { ...blankPair }])}>+ Add</button>}
    </div>
  );
}

function Picture({ kind, has, label, bump, version }: { kind: "hero" | "about"; has: boolean; label: string; bump: () => void; version: number }) {
  const act = useAction(bump);
  return (
    <div className="field">
      <label htmlFor={`pic-${kind}`}>{label}</label>
      {has && <img src={`/api/v1/site/image/${kind}?v=${version}`} alt="" style={{ maxHeight: 90, maxWidth: "100%", display: "block", marginBottom: 8, borderRadius: 8 }} />}
      <input id={`pic-${kind}`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) act.run(async () => api(`site/image/${kind}`, "POST", { data: await shrink(f) })); }} />
      {has && <div style={{ marginTop: 6 }}><button type="button" className="icon-btn danger" onClick={() => act.run(() => api(`site/image/${kind}`, "DELETE"), "Remove this picture?")}>Remove picture</button></div>}
      <Err m={act.error} />
    </div>
  );
}

const TABS = ["Basics", "Home page", "About", "Contact and SEO"] as const;

export function Website() {
  const can = useCan();
  const { data, error, reload } = useLoad<Row>("site");
  const [v, setV] = useState<Row | null>(null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Basics");
  const [pics, setPics] = useState(0);
  const [dirty, setDirty] = useState(false);
  const act = useAction();
  const dirtyNow = useRef(false);
  dirtyNow.current = dirty;
  // a reload after a picture upload must not throw away what is being typed
  useEffect(() => { if (data && !dirtyNow.current) setV(data.content); }, [data]);
  if (!v) return error ? <Err m={error} /> : <Loading />;
  const w = can("site:write");
  const up = (path: string[], val: unknown) => { setDirty(true); setV((o) => { const n = structuredClone(o!); let t: Row = n; path.slice(0, -1).forEach((k) => (t = t[k])); t[path[path.length - 1]] = val; return n; }); };
  const save = () => act.run(async () => { await api("site", "PUT", v); dirtyNow.current = false; setDirty(false); await reload(); return "Website saved"; });
  const seed = () => act.run(async () => { const r = await api("site/seed", "POST"); await reload(); return Object.keys(r.added).length ? "Sample products, brands, guides and a page added" : "Your lists already have content"; }, "Add sample products, brands, guides and a page? Only empty lists are filled.");
  const sample = () => act.run(async () => { const r = await api("site/sample"); setV(r.content); setDirty(true); return "Sample wording loaded. Press Save to keep it."; }, "Replace the text on all tabs with the sample wording? Nothing is saved until you press Save.");
  const t = (path: string[], label: string, o: { area?: boolean; hint?: string; type?: string } = {}) => <Text key={path.join(".")} label={label} value={path.reduce((a: any, k) => a[k], v)} onChange={(x) => up(path, x)} {...o} />;
  const site = typeof window !== "undefined" ? `${location.origin}/site` : "/site";
  return (
    <>
      <PageHead eyebrow={dirty ? "Unsaved changes" : data?.content?.published ? "Live" : "Not published"} title="Website">
        <a className="btn-secondary" href="/site" target="_blank" rel="noopener">View site</a>
        {w && <button className="btn-accent-sm" disabled={act.busy} onClick={save}>Save</button>}
      </PageHead>
      <Err m={act.error} />
      <div className="profile-card" style={{ maxWidth: 720, marginBottom: 12 }}>
        <div className="field-hint">Your public website is at <b>{site}</b>. {data?.saved ? "" : "Nothing saved yet: the fields below show sample wording you can edit."}</div>
        {w && <div className="row-actions" style={{ justifyContent: "flex-start", marginTop: 8, flexWrap: "wrap" }}>
          <button className="btn-secondary" disabled={act.busy} onClick={seed}>Add sample products and guides</button>
          <button className="btn-secondary" disabled={act.busy} onClick={sample}>Reset text to sample</button>
        </div>}
        <div className="field-hint" style={{ marginTop: 8 }}>Sample wording is only a starting point. Replace it with your own details and photos before you publish.</div>
      </div>
      <div className="tabs" role="tablist" style={{ display: "flex", gap: 6, overflowX: "auto", marginBottom: 12 }}>
        {TABS.map((x) => <button key={x} role="tab" aria-selected={tab === x} className={tab === x ? "btn-accent-sm" : "btn-secondary"} onClick={() => setTab(x)}>{x}</button>)}
      </div>
      <fieldset disabled={!w} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="profile-card" style={{ maxWidth: 720 }}>
          {tab === "Basics" && <>
            <div className="field"><label><input type="checkbox" checked={!!v.published} onChange={(e) => up(["published"], e.target.checked)} /> Publish the website</label><div className="field-hint">When off, visitors see a “Page not found” page.</div></div>
            {t(["brand", "tagline"], "Tagline under the name")}
            {t(["brand", "since"], "Serving since (year)")}
            {t(["hero", "eyebrow"], "Small line above the main heading")}
            {t(["hero", "title"], "Main heading")}
            {t(["hero", "text"], "Intro text", { area: true })}
            {t(["hero", "primaryLabel"], "Main button label")}
            {t(["hero", "secondaryLabel"], "Second button label")}
            <div className="field"><label>Website colours</label><div className="field-hint">Match your logo. Leave as is for the default gold and navy.</div>
              {([["color", "Main colour", "#D4AF37"], ["color2", "Second colour", "#FF6B35"], ["dark", "Dark colour (headings, footer)", "#2C2C54"]] as const).map(([k, l, d]) => (
                <label key={k} style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0", fontWeight: 400 }}>
                  <input type="color" aria-label={l} value={v.brand[k] || d} onChange={(e) => up(["brand", k], e.target.value)} style={{ width: 48, height: 36, padding: 0 }} /> {l}
                  {v.brand[k] && <button type="button" className="icon-btn" onClick={() => up(["brand", k], "")}>Reset</button>}
                </label>))}
            </div>
            <Picture kind="hero" has={!!data?.images?.hero} label="Home page picture: PNG or JPEG (resized for you)" bump={() => { setPics((x) => x + 1); reload(); }} version={pics} />
          </>}
          {tab === "Home page" && <>
            <PairList title="Key numbers" hint="Shown in a strip under the main heading, for example 10+ / Years of experience." items={v.stats} single={["value", "label"]} max={8} onChange={(x) => up(["stats"], x)} />
            <PairList title="Solutions" hint="Shown on the home page and the Solutions page." items={v.solutions} max={8} onChange={(x) => up(["solutions"], x)} />
            <PairList title="Why customers choose us" items={v.why} max={8} onChange={(x) => up(["why"], x)} />
            <PairList title="Sectors we serve" items={v.sectors} max={12} onChange={(x) => up(["sectors"], x)} />
            <Text label="Client names (one per line)" area value={(v.clients ?? []).join("\n")} onChange={(x) => up(["clients"], x.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 30))} hint="Shown as a “Trusted by” list. Leave empty to hide it." />
            {t(["cta", "title"], "Quote banner heading")}
            {t(["cta", "text"], "Quote banner text", { area: true })}
          </>}
          {tab === "About" && <>
            {t(["about", "title"], "Heading")}
            {t(["about", "intro"], "Short introduction", { area: true })}
            {t(["about", "body"], "Main text", { area: true, hint: "Blank line = new paragraph. Start a line with “## ” for a heading or “- ” for a bullet." })}
            {t(["about", "mission"], "Mission", { area: true })}
            {t(["about", "vision"], "Vision", { area: true })}
            <PairList title="Values" items={v.about.values} max={6} onChange={(x) => up(["about", "values"], x)} />
            <Picture kind="about" has={!!data?.images?.about} label="About page picture" bump={() => { setPics((x) => x + 1); reload(); }} version={pics} />
          </>}
          {tab === "Contact and SEO" && <>
            {t(["brand", "address"], "Address", { area: true })}
            {t(["brand", "phone"], "Phone", { type: "tel" })}
            {t(["brand", "phone2"], "Second phone", { type: "tel" })}
            {t(["brand", "email"], "Email", { type: "email" })}
            {t(["brand", "whatsapp"], "WhatsApp number", { hint: "Digits with country code, for example 919876543210. Adds a WhatsApp button." })}
            {t(["brand", "hours"], "Opening hours")}
            {t(["brand", "facebook"], "Facebook page link")}
            {t(["brand", "instagram"], "Instagram link")}
            {t(["brand", "linkedin"], "LinkedIn link")}
            {t(["brand", "youtube"], "YouTube link")}
            {t(["seo", "title"], "Search result title", { hint: "Up to 70 characters." })}
            {t(["seo", "description"], "Search result description", { area: true, hint: "Up to 170 characters." })}
          </>}
          {w && <button className="btn-accent-sm" disabled={act.busy} onClick={save}>Save</button>}
        </div>
      </fieldset>
    </>
  );
}
