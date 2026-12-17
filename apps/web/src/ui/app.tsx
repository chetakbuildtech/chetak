"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, Me, MeContext, label, initials } from "./lib";
import { Err, Input, Loading } from "./components";
import { ResourcePage, CustomerProfile, Pipeline, RecordPage } from "./crm";
import { DocList, DocPage, KINDS } from "./docs";
import { Dashboard, Transactions, Users, Roles, Company, Audit, Platform, Security } from "./admin";

const NAV: [string, [string, string, string][]][] = [
  ["Operations", [["", "Dashboard", "dashboard:read"], ["items", "Stock items", "stock:read"], ["transactions", "Transactions", "stock:read"], ["warehouses", "Warehouses", "stock:read"]]],
  ["Sales & CRM", [["customers", "Customers", "crm:read"], ["pipeline", "Pipeline", "crm:read"], ["followups", "Follow-ups", "crm:read"], ["quotations", "Quotations", "sales:read"], ["proformas", "Proforma invoices", "sales:read"], ["invoices", "Invoices", "sales:read"]]],
  ["Purchasing", [["vendors", "Vendors", "purchase:read"], ["purchase-orders", "Purchase orders", "purchase:read"]]],
  ["Administration", [["platform", "Companies", "platform:manage"], ["users", "Users", "users:read"], ["roles", "Roles & permissions", "users:read"], ["company", "Company profile", "company:write"], ["audit", "Audit log", "audit:read"]]],
];

function Login() {
  const [v, setV] = useState({ email: "", password: "", code: "" });
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await api("auth/login", "POST", { email: v.email, password: v.password, ...(v.code ? { code: v.code } : {}) });
      location.href = "/";
    } catch (err) {
      const needs = err instanceof ApiError && err.details?.totpRequired;
      if (needs && !needCode) setNeedCode(true); else setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="login"><form className="modal" onSubmit={submit}>
      <div className="page-eyebrow">Stock Manager · CRM</div><h1 className="page-title" style={{ marginBottom: 20 }}>Sign in to Chetak</h1>
      <Err m={error} />
      <Input f={{ name: "email", label: "Email or username" }} value={v.email} onChange={(email) => setV({ ...v, email })} />
      <Input f={{ name: "password", label: "Password", type: "password" }} value={v.password} onChange={(password) => setV({ ...v, password })} />
      {needCode && <Input f={{ name: "code", label: "6 digit code from your authenticator app" }} value={v.code} onChange={(code) => setV({ ...v, code })} />}
      <button className="btn-accent-sm" style={{ width: "100%" }} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form></div>
  );
}

function Screen({ parts }: { parts: string[] }) {
  const [a = "", b] = parts;
  if (KINDS[a]) return b ? <DocPage key={`${a}/${b}`} slug={a} id={b} /> : <DocList key={a} slug={a} />;
  if (a === "customers" && b) return <CustomerProfile key={b} id={b} />;
  if (b && (a === "vendors" || a === "items" || a === "warehouses")) return <RecordPage key={`${a}/${b}`} name={a} id={b} />;
  if (["customers", "followups", "vendors", "warehouses", "items"].includes(a)) return <ResourcePage key={a} name={a} />;
  const pages: Record<string, React.ReactNode> = { "": <Dashboard />, pipeline: <Pipeline />, transactions: <Transactions />, users: <Users />, roles: <Roles />, company: <Company />, audit: <Audit />, platform: <Platform />, security: <Security /> };
  return pages[a] ?? <div className="empty">Page not found. <Link href="/">Go to the start</Link></div>;
}

export default function App() {
  const path = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const login = path === "/login";
  useEffect(() => { if (!login) api<Me>("auth/me").then(setMe, (e) => (e.status === 401 ? (location.href = "/login") : setError(e.message))); }, [login]);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    if (!me) return;
    if (me.mfaPending && path !== "/security") router.replace("/security");
    else if (me.user.role === "DEVELOPER" && path === "/") router.replace("/platform");
  }, [me, path, router]);
  if (login) return <Login />;
  const signOut = async () => { try { await api("auth/logout", "POST", {}); } finally { location.href = "/login"; } };
  if (error) return <div className="content"><Err m={error} /><button className="btn-secondary" onClick={signOut}>Sign out</button></div>;
  if (!me) return <Loading />;
  const parts = path.split("/").filter(Boolean);
  const redirecting = (me.mfaPending && path !== "/security") || (me.user.role === "DEVELOPER" && path === "/");
  return (
    <MeContext.Provider value={me}>
      <div className="app-shell">
        <aside className={`sidebar ${menu ? "open" : ""}`}>
          <div className="side-brand"><div className="stamp-mark">CK</div><div className="side-brand-text">Chetak<span>{me.company?.name ?? "Developer"}</span></div></div>
          {!me.mfaPending && NAV.map(([section, links]) => {
            const mine = links.filter(([, , p]) => me.permissions.includes(p) && (me.company || p === "platform:manage"));
            return mine.length ? <div key={section}><div className="side-section-label">{section}</div><ul className="side-nav">{mine.map(([slug, name]) => <li key={slug}><Link href={`/${slug}`} className={(parts[0] ?? "") === slug ? "active" : ""}><span className="dot" />{name}</Link></li>)}</ul></div> : null;
          })}
          <div className="sidebar-foot"><div className="avatar">{initials(me.user.name)}</div><div style={{ flex: 1 }}><div className="sidebar-foot-name">{me.user.name}</div><div className="sidebar-foot-role">{label(me.user.role)}</div></div></div>
        </aside>
        <div className="main">
          <div className="topbar">
            <div className="breadcrumb"><button className="icon-btn menu-btn" aria-label="Menu" onClick={() => setMenu(!menu)}>☰</button> Chetak / <b>{label(parts[0] ?? "dashboard").replace("-", " ")}</b></div>
            <div className="topbar-right"><Link className="btn-secondary" href="/security">Security</Link><button className="btn-secondary" onClick={signOut}>Sign out</button></div>
          </div>
          <main className="content"><Suspense fallback={<Loading />}>{redirecting ? <Loading /> : <Screen parts={parts} />}</Suspense></main>
        </div>
      </div>
    </MeContext.Provider>
  );
}
