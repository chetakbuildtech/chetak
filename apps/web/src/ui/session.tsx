"use client";
import { useEffect, useRef, useState } from "react";
import { Clock } from "lucide-react";

const LIMIT = 10 * 60, WARN = 60; // seconds
const KEY = "chetak:active";

/** Signs out after ten idle minutes, with a one minute warning. Activity in any tab counts. */
export function useIdleSignOut(on: boolean, signOut: (message?: string) => void) {
  const [left, setLeft] = useState<number | null>(null);
  const last = useRef(0), warning = useRef(false);
  const touch = () => { last.current = Date.now(); warning.current = false; setLeft(null); try { localStorage.setItem(KEY, String(last.current)); } catch {} };
  useEffect(() => {
    if (!on) { setLeft(null); warning.current = false; return; }
    touch();
    let stored = 0;
    // once the warning shows, only its buttons keep the session
    const move = () => { if (!warning.current && Date.now() - stored > 5000) { stored = Date.now(); touch(); } };
    const events = ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"];
    events.forEach((e) => addEventListener(e, move, true));
    const timer = setInterval(() => {
      let shared = 0;
      try { shared = Number(localStorage.getItem(KEY)) || 0; } catch {}
      const remaining = LIMIT - Math.floor((Date.now() - Math.max(shared, last.current)) / 1000);
      warning.current = remaining <= WARN;
      setLeft(warning.current ? Math.max(0, remaining) : null);
      if (remaining <= 0) { clearInterval(timer); signOut("Signed out after 10 minutes without activity"); }
    }, 1000);
    return () => { clearInterval(timer); events.forEach((e) => removeEventListener(e, move, true)); };
  }, [on, signOut]);
  const dialog = on && left !== null ? (
    <div className="overlay center"><div className="confirm" role="alertdialog" aria-modal="true" aria-label="Session expiring">
      <div className="confirm-head"><span className="confirm-icon"><Clock size={19} /></span><b>Session expiring soon</b></div>
      <p>You will be signed out in <b>{left}s</b> because there has been no activity.</p>
      <div className="confirm-foot"><button className="btn-secondary" onClick={() => signOut()}>Sign out now</button><button autoFocus className="btn-accent-sm" onClick={touch}>Stay signed in</button></div>
    </div></div>
  ) : null;
  return { dialog };
}
