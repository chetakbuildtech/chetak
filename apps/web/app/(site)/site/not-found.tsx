import Link from "next/link";
export default function NotFound() {
  return <section className="sx-wrap sx-empty"><h1>Page not found</h1><p>We could not find that page.</p><Link className="sx-btn" href="/site">Go to the home page</Link></section>;
}
