"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Row = Record<string, any>;
export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: any) { super(message); }
}

/** fetch that explains a dead connection in plain words. */
const send = (url: string, init: RequestInit) => fetch(url, init).catch(() => { throw new ApiError("No internet connection. Check your network and try again.", 0); });

const csrf = () => document.cookie.match(/(?:^|; )csrf=([^;]+)/)?.[1] ?? "";
let refreshing: Promise<boolean> | null = null;

export async function api<T = any>(path: string, method = "GET", data?: unknown, retry = true): Promise<T> {
  const res = await send(`/api/v1/${path}`, {
    method,
    headers: { ...(data !== undefined ? { "content-type": "application/json" } : {}), ...(method !== "GET" ? { "x-csrf-token": csrf() } : {}) },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  });
  if (res.status === 401 && retry && !path.startsWith("auth/login") && !path.startsWith("auth/refresh")) {
    refreshing ??= send("/api/v1/auth/refresh", { method: "POST" }).then((r) => r.ok).finally(() => (refreshing = null));
    if (await refreshing) return api<T>(path, method, data, false);
    if (location.pathname !== "/login") location.href = "/login";
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(out.error ?? "Something went wrong", res.status, out.details);
  return out as T;
}

export function useLoad<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    setError("");
    api<T>(path).then((d) => live && setData(d), (e) => live && setError(e.message));
    return () => { live = false; };
  }, [path, n]);
  return { data, error, reload: useCallback(() => setN((x) => x + 1), []) };
}

export interface Me { user: Row; permissions: string[]; mfaPending: boolean; company: Row | null }
export const MeContext = createContext<Me>(null as unknown as Me);
export const useMe = () => useContext(MeContext);
export const useCan = () => { const me = useContext(MeContext); return (p: string) => me.permissions.includes(p); };

export const inr = (paise = 0) => "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const day = (d?: string) => (d ? new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
/** date and time in Indian time, for logs: 26 Dec 2026, 9:24 pm */
export const when = (d?: string | Date) => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).replace(/\b(am|pm)\b/i, (m) => m.toLowerCase()) : "—");
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export const label = (s = "") => s.charAt(0).toUpperCase() + s.slice(1).replace(/[_.]/g, " ").toLowerCase();
export const initials = (s = "") => s.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const STAMP: Record<string, string> = { paid: "ok", accepted: "ok", received: "ok", synced: "ok", won: "ok", active: "ok", done: "ok", sent: "pending", issued: "pending", pending: "pending", negotiation: "pending", partial: "partial", quoted: "partial", draft: "draft", inactive: "draft", overdue: "low", expired: "low", rejected: "low", cancelled: "low", failed: "failed", lost: "low", suspended: "low", low: "low" };
export const Stamp = ({ s }: { s: string }) => <span className={`stamp ${STAMP[s] ?? "draft"}`}>{label(s)}</span>;
