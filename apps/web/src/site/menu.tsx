"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

/** Phone menu: closes itself after a link is chosen, on Escape and on an outside tap. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const path = usePathname();
  useEffect(() => { if (ref.current) ref.current.open = false; }, [path]);
  useEffect(() => {
    const out = (e: Event) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && ref.current) ref.current.open = false; };
    document.addEventListener("pointerdown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc); };
  }, []);
  return <details className="sx-menu" ref={ref}><summary aria-label="Menu"><span /><span /><span /></summary>{children}</details>;
}

/** Round button that appears after scrolling and takes you back to the top. */
export function ToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => { const f = () => setShow(scrollY > 700); f(); addEventListener("scroll", f, { passive: true }); return () => removeEventListener("scroll", f); }, []);
  return <button type="button" aria-label="Back to top" className={`sx-top-btn${show ? " on" : ""}`} onClick={() => scrollTo({ top: 0, behavior: "smooth" })} tabIndex={show ? 0 : -1}>↑</button>;
}

/** Copies the page address, or opens the phone's share sheet. */
export function ShareButton({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const go = async () => {
    const url = location.href;
    try { if (navigator.share) { await navigator.share({ title, url }); return; } await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* cancelled */ }
  };
  return <button type="button" className="sx-btn sx-btn-ghost" onClick={go}>{done ? "Link copied" : "Share"}</button>;
}

export const Back = ({ href, label }: { href: string; label: string }) => <Link className="sx-back" href={href}>← {label}</Link>;
