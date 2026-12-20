import { NextRequest, NextResponse } from "next/server";

/**
 * Lets one deployment serve both the sign-in app and the public website.
 * Hosts listed in SITE_HOSTS (comma separated, for example "www.example.com,example.com") show the website at their root.
 * Every other host keeps the app at the root and the website under /site.
 */
export function proxy(req: NextRequest) {
  const hosts = (process.env.SITE_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const mapped = hosts.includes(host);
  const headers = new Headers(req.headers);
  headers.set("x-site-base", mapped ? "" : "/site");
  const path = req.nextUrl.pathname;
  if (mapped && !path.startsWith("/api/") && !path.startsWith("/_next/") && path !== "/robots.txt" && path !== "/sitemap.xml" && !path.startsWith("/site")) {
    const url = req.nextUrl.clone();
    url.pathname = `/site${path === "/" ? "" : path}`;
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
