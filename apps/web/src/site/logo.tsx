"use client";
import { useState } from "react";

/** Company logo for the header. A wide logo that already carries the name hides the text beside it. */
export default function Logo({ name, tagline }: { name: string; tagline?: string }) {
  const [wide, setWide] = useState(false);
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={`sx-logoimg${wide ? " wide" : ""}`} src="/api/v1/public/image/logo" alt={wide ? name : ""} height={44}
        ref={(el) => { if (el?.complete && el.naturalHeight && el.naturalWidth / el.naturalHeight > 1.5) setWide(true); }}
        onLoad={(e) => setWide(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight > 1.5)} />
      <span className={wide ? "sx-vh" : ""}><b>{name}</b>{tagline && <small>{tagline}</small>}</span>
    </>
  );
}
