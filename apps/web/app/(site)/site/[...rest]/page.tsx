import { notFound } from "next/navigation";
// Unknown addresses under /site get the website's own "not found" page instead of the app shell.
export default function Unknown() { notFound(); }
