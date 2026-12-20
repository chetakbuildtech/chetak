import { NextRequest, NextResponse } from "next/server";

/**
 * Lets one deployment serve both the sign-in app and the public website.
 * Hosts listed in SITE_HOSTS (comma separated, for example "www.example.com,example.com") show the website at their root.
 * Every other host keeps the app at the root and the website under /site.
 */
const SITE_PATHS = /^\/(about|products|solutions|resources|contact|request-quote|p)(\/|$)/;

export function proxy(req: NextRequest) {
  const hosts = (process.env.SITE_HOSTS ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const path = req.nextUrl.pathname;
  const dedicated = hosts.includes(host);
  // By default the website is the front door of the domain; people who are signed in still land on their dashboard at "/".
  const atRoot = process.env.SITE_AT_ROOT !== "false";
  const signedIn = req.cookies.has("csrf");
  const plain = path.startsWith("/api/") || path.startsWith("/_next/") || path.startsWith("/site");
  const sitePage = !plain && path !== "/robots.txt" && path !== "/sitemap.xml" && (dedicated || SITE_PATHS.test(path) || (atRoot && path === "/" && !signedIn));
  const headers = new Headers(req.headers);
  headers.set("x-site-base", dedicated || atRoot ? "" : "/site");
  // a page that was already rewritten from the domain root keeps the root-style links
  if (path.startsWith("/site") && !req.headers.has("x-site-base")) headers.set("x-site-base", "/site");
  if (sitePage) {
    const url = req.nextUrl.clone();
    url.pathname = `/site${path === "/" ? "" : path}`;
    return NextResponse.rewrite(url, { request: { headers } });
  }
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
