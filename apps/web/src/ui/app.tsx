"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError, Me, MeContext, label, initials } from "./lib";
import { Err, Input, Loading } from "./components";
import { Feedback, toast } from "./feedback";
import { useIdleSignOut } from "./session";
import { LayoutDashboard, Package, ArrowLeftRight, Warehouse, Users as UsersIcon, KanbanSquare, BellRing, FileText, FileCheck2, Receipt, Truck, ShoppingCart, Building2, UserCog, ShieldCheck, Settings, ScrollText, Menu, X, Moon, Sun, LogOut, ChevronDown, ChevronRight, Eye, EyeOff, ArrowRight, Loader2, Lock, Globe, Boxes, Award, BookOpen, FilePlus, Inbox } from "lucide-react";
import { ResourcePage, CustomerProfile, Pipeline, RecordPage } from "./crm";
import { DocList, DocPage, KINDS } from "./docs";
import { Website } from "./website";
import { Dashboard, Transactions, Users, Roles, Company, Audit, Platform, Security } from "./admin";

const NAV: [string, [string, string, string][]][] = [
  ["Operations", [["", "Dashboard", "dashboard:read"], ["items", "Stock items", "stock:read"], ["transactions", "Transactions", "stock:read"], ["warehouses", "Warehouses", "stock:read"]]],
  ["Sales & CRM", [["customers", "Customers", "crm:read"], ["pipeline", "Pipeline", "crm:read"], ["followups", "Follow-ups", "crm:read"], ["quotations", "Quotations", "sales:read"], ["proformas", "Proforma invoices", "sales:read"], ["invoices", "Invoices", "sales:read"]]],
  ["Purchasing", [["vendors", "Vendors", "purchase:read"], ["purchase-orders", "Purchase orders", "purchase:read"]]],
  ["Website", [["website", "Website content", "site:write"], ["webproducts", "Web products", "site:write"], ["webbrands", "Brands", "site:write"], ["webguides", "Guides", "site:write"], ["webpages", "Extra pages", "site:write"], ["enquiries", "Enquiries", "crm:read"]]],
  ["Administration", [["platform", "Companies", "platform:manage"], ["users", "Users", "users:read"], ["roles", "Roles & permissions", "users:read"], ["company", "Company profile", "company:write"], ["audit", "Audit log", "audit:read"]]],
];

const ICONS: Record<string, React.ElementType> = { "": LayoutDashboard, items: Package, transactions: ArrowLeftRight, warehouses: Warehouse, customers: UsersIcon, pipeline: KanbanSquare, followups: BellRing, quotations: FileText, proformas: FileCheck2, invoices: Receipt, vendors: Truck, "purchase-orders": ShoppingCart, platform: Building2, website: Globe, webproducts: Boxes, webbrands: Award, webguides: BookOpen, webpages: FilePlus, enquiries: Inbox, users: UserCog, roles: ShieldCheck, company: Settings, audit: ScrollText };
const BOTTOM = ["", "customers", "quotations", "invoices", "items"];

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => { try { setDark(localStorage.getItem("theme") === "dark"); } catch {} }, []);
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);
  return { dark, toggle: () => setDark((d) => { try { localStorage.setItem("theme", d ? "light" : "dark"); } catch {} return !d; }) };
}

const ThemeButton = ({ dark, toggle }: { dark: boolean; toggle: () => void }) => <button type="button" className="round-btn" aria-label="Toggle theme" onClick={toggle}>{dark ? <Sun size={16} /> : <Moon size={16} />}</button>;

/** Company logo from the public site settings. Shows the CK mark until it loads, or when none is set or the site is unpublished. */
function BrandLogo({ wrap = "", fallback }: { wrap?: string; fallback?: React.ReactNode }) {
  const [state, setState] = useState<"wait" | "ok" | "none">("wait");
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => { const el = img.current; if (el?.complete) setState(el.naturalWidth > 0 ? "ok" : "none"); }, []);
  return (
    <>
      {state !== "ok" && (fallback ?? null)}
      {state !== "none" && (
        <div className={wrap} style={state === "wait" ? { position: "absolute", opacity: 0, pointerEvents: "none" } : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={img} className="logo-img" src="/api/v1/public/image/logo" alt="Chetak Buildtech" onLoad={() => setState("ok")} onError={() => setState("none")} />
        </div>
      )}
    </>
  );
}

function Login({ theme }: { theme: ReturnType<typeof useTheme> }) {
  const router = useRouter();
  const [v, setV] = useState({ email: "", password: "", code: "" });
  const [needCode, setNeedCode] = useState(false);
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError("");
    const missing = { ...(v.email.trim() ? {} : { email: "Email or username is required" }), ...(v.password ? {} : { password: "Password is required" }) };
    setErrors(missing);
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await api("auth/login", "POST", { email: v.email, password: v.password, ...(v.code ? { code: v.code } : {}) });
      toast("Signed in successfully");
      router.replace("/");
    } catch (err) {
      const needs = err instanceof ApiError && err.details?.totpRequired;
      if (needs && !needCode) setNeedCode(true);
      else setError(navigator.onLine ? (err as Error).message : "No internet connection");
      setBusy(false);
    }
  }
  return (
    <div className="signin">
      <div className="signin-hero">
        <BrandLogo wrap="signin-logo" fallback={<div className="brand"><div className="brand-mark">CK</div><div><b>Chetak</b><span>Stock, sales and CRM</span></div></div>} />
        <div>
          <h2>Manage your <em>business operations</em> with confidence.</h2>
          <p>Quotations, proforma and tax invoices, stock and follow-ups, all in one place.</p>
          <ul>
            {([[ShieldCheck, "Secure sign-in", "Two-factor protection for administrators"], [FileText, "GST documents", "Your letterhead, bank details and terms"], [Package, "Live stock", "Receipts and dispatches update quantities"]] as const).map(([Icon, t, d]) => <li key={t}><i><Icon size={16} /></i><div><b>{t}</b><span>{d}</span></div></li>)}
          </ul>
        </div>
        <small>© {new Date().getFullYear()} Chetak. All rights reserved.</small>
      </div>
      <div className="signin-side">
        <div className="signin-top"><ThemeButton {...theme} /></div>
        <form className="signin-form" onSubmit={submit} noValidate>
          <BrandLogo wrap="signin-mobile-logo" />
          <h1>Welcome back</h1><p>Sign in to continue to Chetak Buildtech.</p>
          <Err m={error} />
          <Input f={{ name: "email", label: "Email or username", autoComplete: "username" }} value={v.email} error={errors.email} onChange={(email) => setV({ ...v, email })} />
          <div className="password-field">
            <Input f={{ name: "password", label: "Password", type: show ? "text" : "password", autoComplete: "current-password" }} value={v.password} error={errors.password} onChange={(password) => setV({ ...v, password })} />
            <button type="button" aria-label={show ? "Hide characters" : "Show characters"} onClick={() => setShow(!show)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
          {needCode && <Input f={{ name: "code", label: "6 digit code from your authenticator app", inputMode: "numeric", autoComplete: "one-time-code", maxLength: 6 }} value={v.code} onChange={(code) => setV({ ...v, code })} />}
          <button className="btn-accent-sm signin-button" disabled={busy}>{busy ? <><Loader2 size={16} className="spin" /> Signing in…</> : <>Sign in <ArrowRight size={16} /></>}</button>
          <div className="signin-note"><Lock size={13} /> Encrypted connection</div>
        </form>
      </div>
    </div>
  );
}

function ProfileMenu({ me, onSignOut }: { me: Me; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, []);
  return (
    <div className="profile-menu" ref={box}>
      <button type="button" className="profile-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><span className="avatar sm">{initials(me.user.name)}</span><span className="who">{me.user.name}</span><ChevronDown size={13} /></button>
      {open && <div className="menu" role="menu">
        <div className="menu-head"><b>{me.user.name}</b><span>{label(me.user.role)}</span></div>
        <Link role="menuitem" href="/security"><ShieldCheck size={15} /> Security and password</Link>
        {me.permissions.includes("company:write") && <Link role="menuitem" href="/company"><Settings size={15} /> Company profile</Link>}
        <button type="button" role="menuitem" className="danger" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
      </div>}
    </div>
  );
}

function Screen({ parts }: { parts: string[] }) {
  const [a = "", b] = parts;
  if (KINDS[a]) return b ? <DocPage key={`${a}/${b}`} slug={a} id={b} /> : <DocList key={a} slug={a} />;
  if (a === "customers" && b) return <CustomerProfile key={b} id={b} />;
  if (b && (a === "vendors" || a === "items" || a === "warehouses")) return <RecordPage key={`${a}/${b}`} name={a} id={b} />;
  if (["customers", "followups", "vendors", "warehouses", "items", "webproducts", "webbrands", "webguides", "webpages", "enquiries"].includes(a)) return <ResourcePage key={a} name={a} />;
  const pages: Record<string, React.ReactNode> = { "": <Dashboard />, pipeline: <Pipeline />, transactions: <Transactions />, users: <Users />, roles: <Roles />, company: <Company />, website: <Website />, audit: <Audit />, platform: <Platform />, security: <Security /> };
  return pages[a] ?? <div className="empty">Page not found. <Link href="/">Go to the start</Link></div>;
}

export default function App() {
  const path = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const login = path === "/login";
  useEffect(() => {
    if (login) { setMe(null); setError(""); return; }
    api<Me>("auth/me").then(setMe, (e) => (e.status === 401 ? router.replace("/login") : setError(e.message)));
  }, [login, router]);
  // after two-factor setup: read the new permissions first, then leave the security page
  useEffect(() => {
    const again = () => api<Me>("auth/me").then((m) => { setMe(m); router.replace("/"); }, (e) => setError(e.message));
    // a saved company profile changes the name in the sidebar, without leaving the page
    const refresh = () => api<Me>("auth/me").then(setMe, () => {});
    addEventListener("chetak:me", again);
    addEventListener("chetak:company", refresh);
    return () => { removeEventListener("chetak:me", again); removeEventListener("chetak:company", refresh); };
  }, [router]);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    if (!me) return;
    if (me.mfaPending && path !== "/security") router.replace("/security");
    else if (me.user.role === "DEVELOPER" && path === "/") router.replace("/platform");
  }, [me, path, router]);
  // signing out swaps the screen in place; the page is never reloaded
  const signOut = useCallback(async (message = "Signed out") => {
    try { await api("auth/logout", "POST", {}); } catch {}
    setMe(null); router.replace("/login"); toast(message);
  }, [router]);
  const idle = useIdleSignOut(!!me && !login, signOut);

  const view = () => {
    if (login) return <Login theme={theme} />;
    if (error) return <div className="content"><Err m={error} /><button className="btn-secondary" onClick={() => signOut()}>Sign out</button></div>;
    if (!me) return <Loading />;
    const parts = path.split("/").filter(Boolean);
    const redirecting = (me.mfaPending && path !== "/security") || (me.user.role === "DEVELOPER" && path === "/");
    const allowed = (p: string) => me.permissions.includes(p) && (!!me.company || p === "platform:manage");
    const here = NAV.flatMap(([, links]) => links).find(([slug]) => slug === (parts[0] ?? ""));
    const title = here?.[1] ?? label(parts[0] ?? "dashboard");
    const link = ([slug, name]: [string, string, string]) => {
      const Icon = ICONS[slug] ?? ChevronRight, on = (parts[0] ?? "") === slug;
      return <li key={slug}><Link href={`/${slug}`} className={on ? "active" : ""} aria-current={on ? "page" : undefined}><Icon size={17} />{name}{on && <ChevronRight size={13} className="go" />}</Link></li>;
    };
    return (
      <MeContext.Provider value={me}>
        <div className="app-shell">
          {menu && <div className="scrim" onClick={() => setMenu(false)} />}
          <aside className={`sidebar ${menu ? "open" : ""}`}>
            <div className="side-brand"><div className="brand-mark">CK</div><div className="side-brand-text">Chetak<span>{me.company?.name ?? "Developer"}</span></div>{menu && <button type="button" className="round-btn" aria-label="Close menu" onClick={() => setMenu(false)}><X size={16} /></button>}</div>
            <div className="user-pill"><span className="avatar sm">{initials(me.user.name)}</span><div><b>{me.user.name}</b><span>{label(me.user.role)}</span></div></div>
            <nav className="side-scroll">
              {!me.mfaPending && NAV.map(([section, links]) => {
                const mine = links.filter(([, , p]) => allowed(p));
                return mine.length ? <div key={section}><div className="side-section-label">{section}</div><ul className="side-nav">{mine.map(link)}</ul></div> : null;
              })}
            </nav>
            <button type="button" className="side-signout" onClick={() => signOut()}><LogOut size={17} /> Sign out</button>
          </aside>
          <div className="main">
            <header className="topbar">
              <button type="button" className="round-btn menu-btn" aria-label="Menu" onClick={() => setMenu(!menu)}><Menu size={18} /></button>
              <div className="top-title"><b>{title}</b><span>Chetak · {label(me.user.role)}</span></div>
              <div className="topbar-right"><ThemeButton {...theme} /><ProfileMenu me={me} onSignOut={() => signOut()} /></div>
            </header>
            <main className="content"><Suspense fallback={<Loading />}>{redirecting ? <Loading /> : <Screen parts={parts} />}</Suspense></main>
          </div>
          {!me.mfaPending && <nav className="bottom-nav">{NAV.flatMap(([, links]) => links).filter(([slug, , p]) => BOTTOM.includes(slug) && allowed(p)).map(([slug, name]) => { const Icon = ICONS[slug]; return <Link key={slug} href={`/${slug}`} className={(parts[0] ?? "") === slug ? "active" : ""}><Icon size={19} /><span>{name}</span></Link>; })}</nav>}
        </div>
      </MeContext.Provider>
    );
  };
  return <>{view()}{idle.dialog}<Feedback /></>;
}
