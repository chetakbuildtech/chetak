import type { Metadata, Viewport } from "next";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "../globals.css";
import App from "@/src/ui/app";

export const metadata: Metadata = { title: "Chetak", description: "CRM, sales documents and stock" };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body><App />{children}</body></html>;
}
