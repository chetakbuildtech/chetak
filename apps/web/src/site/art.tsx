/* Original illustrations, drawn in code, shown wherever a company has not uploaded its own photo. */
const PAL = [
  { bg1: "#E3F4F4", bg2: "#BFE6E6", main: "#0F8B8D", dark: "#0B2545", light: "#7FD1D3" },
  { bg1: "#E6EEFC", bg2: "#C5D6F8", main: "#2563EB", dark: "#0B2545", light: "#8FB0F5" },
  { bg1: "#E9ECF8", bg2: "#CBD2EE", main: "#4457B5", dark: "#0B2545", light: "#98A4DD" },
  { bg1: "#E8F1F4", bg2: "#C6DCE4", main: "#2C7A91", dark: "#0B2545", light: "#8DBBCB" },
  { bg1: "#E2F6F0", bg2: "#BDE8DC", main: "#10916F", dark: "#0B2545", light: "#7DD1B9" },
];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
type Kind = "pail" | "bag" | "cartridge" | "roll" | "floor" | "board";
const kindOf = (name: string, category = ""): Kind => {
  const pick = (text: string): Kind | null => {
  const t = text.toLowerCase();
  if (/board|filler board|waterstop/.test(t)) return "board";
  if (/sealant|cartridge|silicone/.test(t)) return "cartridge";
  if (/membrane|roll|sheet|felt/.test(t)) return "roll";
  if (/floor|topping|screed/.test(t)) return "floor";
  if (/mortar|grout|adhesive|powder|plaster|putty/.test(t)) return "bag";
  return null;
  };
  return pick(name) ?? pick(category) ?? "pail";
};

/** A packaging picture matched to the product's name and category: pail, bag, cartridge, roll, floor or board. */
export function ProductArt({ name, category = "" }: { name: string; category?: string }) {
  const k = kindOf(name, category);
  const c = PAL[hash(category || name) % PAL.length];
  const id = `pa${hash(name + category)}`;
  return (
    <svg className="sx-art" viewBox="0 0 320 200" role="img" aria-label={name} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c.bg1} /><stop offset="1" stopColor={c.bg2} /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor={c.main} /><stop offset="1" stopColor={c.dark} /></linearGradient>
      </defs>
      <rect width="320" height="200" fill={`url(#${id})`} />
      <circle cx="270" cy="30" r="70" fill="#fff" opacity=".35" />
      <path d="M0 170 L320 150 V200 H0Z" fill={c.main} opacity=".12" />
      <ellipse cx="160" cy="172" rx="86" ry="9" fill={c.dark} opacity=".12" />
      {k === "pail" && <g>
        <path d="M106 70 L118 168 Q160 178 202 168 L214 70Z" fill={`url(#${id}b)`} />
        <ellipse cx="160" cy="70" rx="54" ry="11" fill={c.light} /><ellipse cx="160" cy="68" rx="46" ry="7" fill="#fff" opacity=".55" />
        <path d="M110 60 Q160 12 210 60" fill="none" stroke={c.dark} strokeWidth="4" strokeLinecap="round" />
        <rect x="124" y="96" width="72" height="44" rx="6" fill="#fff" /><rect x="132" y="106" width="40" height="6" rx="3" fill={c.main} /><rect x="132" y="118" width="54" height="4" rx="2" fill={c.dark} opacity=".35" /><rect x="132" y="127" width="32" height="4" rx="2" fill={c.dark} opacity=".25" />
      </g>}
      {k === "bag" && <g>
        <path d="M112 42 H208 L216 168 Q160 180 104 168Z" fill={`url(#${id}b)`} />
        <path d="M112 42 Q160 56 208 42 L206 54 Q160 68 114 54Z" fill={c.light} />
        <path d="M120 48 l6 6 6 -6 6 6 6 -6 6 6 6 -6 6 6 6 -6 6 6 6 -6 6 6 6 -6 6 6" fill="none" stroke={c.dark} strokeWidth="1.5" opacity=".4" />
        <rect x="124" y="86" width="72" height="62" rx="6" fill="#fff" /><rect x="133" y="97" width="44" height="7" rx="3" fill={c.main} /><rect x="133" y="111" width="54" height="4" rx="2" fill={c.dark} opacity=".35" /><rect x="133" y="120" width="40" height="4" rx="2" fill={c.dark} opacity=".25" /><rect x="133" y="132" width="26" height="8" rx="4" fill={c.light} />
      </g>}
      {k === "cartridge" && <g transform="rotate(-18 160 110)">
        <rect x="70" y="86" width="150" height="48" rx="8" fill={`url(#${id}b)`} /><rect x="214" y="96" width="22" height="28" rx="3" fill={c.light} /><path d="M236 104 L268 110 L236 116Z" fill={c.dark} />
        <rect x="92" y="95" width="90" height="30" rx="5" fill="#fff" /><rect x="100" y="102" width="46" height="6" rx="3" fill={c.main} /><rect x="100" y="113" width="64" height="4" rx="2" fill={c.dark} opacity=".3" />
        <rect x="58" y="92" width="16" height="36" rx="4" fill={c.dark} />
      </g>}
      {k === "roll" && <g>
        <rect x="70" y="78" width="180" height="70" rx="6" fill={`url(#${id}b)`} />
        <ellipse cx="70" cy="113" rx="18" ry="35" fill={c.light} /><ellipse cx="70" cy="113" rx="9" ry="18" fill={c.dark} />
        <ellipse cx="250" cy="113" rx="18" ry="35" fill={c.dark} opacity=".85" />
        <path d="M70 148 Q160 176 250 148" fill="none" stroke={c.main} strokeWidth="2" opacity=".4" />
        <rect x="120" y="98" width="86" height="30" rx="5" fill="#fff" opacity=".92" /><rect x="128" y="106" width="44" height="6" rx="3" fill={c.main} /><rect x="128" y="117" width="62" height="4" rx="2" fill={c.dark} opacity=".3" />
      </g>}
      {k === "floor" && <g>
        <path d="M30 188 L90 100 H230 L290 188Z" fill={c.main} />
        {[0, 1, 2, 3, 4].map((i) => <path key={i} d={`M${90 + i * 28} 100 L${30 + i * 65} 188`} stroke="#fff" strokeOpacity=".22" strokeWidth="1.5" />)}
        {[0, 1, 2].map((i) => <path key={i} d={`M${80 - i * 18} ${118 + i * 28} H${240 + i * 18}`} stroke="#fff" strokeOpacity=".22" strokeWidth="1.5" />)}
        <path d="M110 104 L150 104 L96 186 L62 186Z" fill="#fff" opacity=".28" />
        <rect x="226" y="62" width="44" height="30" rx="4" fill={c.dark} /><rect x="232" y="68" width="32" height="5" rx="2" fill={c.light} />
      </g>}
      {k === "board" && <g>
        <path d="M70 120 L200 96 L252 118 L122 144Z" fill={c.light} /><path d="M70 120 V136 L122 160 V144Z" fill={c.main} /><path d="M122 144 L252 118 V134 L122 160Z" fill={c.dark} opacity=".85" />
        <path d="M84 100 L214 76 L266 98 L136 122Z" fill={c.main} opacity=".55" /><path d="M84 100 V112 L136 136 V122Z" fill={c.dark} opacity=".45" />
      </g>}
    </svg>
  );
}

/** Home page hero illustration: a building going up on a waterproofed, layered base. */
export function HeroArt() {
  return (
    <svg className="sx-hero-art" viewBox="0 0 520 430" role="img" aria-label="Building under construction on a protected foundation">
      <defs>
        <linearGradient id="ha-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#DCEFF2" /><stop offset="1" stopColor="#F3F9FB" /></linearGradient>
        <linearGradient id="ha-t1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#0F8B8D" /><stop offset="1" stopColor="#0B2545" /></linearGradient>
        <linearGradient id="ha-t2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#2563EB" /><stop offset="1" stopColor="#1E3A8A" /></linearGradient>
      </defs>
      <rect width="520" height="430" rx="24" fill="url(#ha-sky)" />
      <circle cx="420" cy="80" r="46" fill="#fff" opacity=".7" /><circle cx="420" cy="80" r="30" fill="#BFE6E6" opacity=".7" />
      <path d="M0 270 Q130 240 260 262 T520 250 V320 H0Z" fill="#CFE5EA" opacity=".7" />
      {/* towers */}
      <rect x="70" y="150" width="110" height="170" rx="4" fill="url(#ha-t1)" />
      <rect x="196" y="90" width="120" height="230" rx="4" fill="url(#ha-t2)" />
      <rect x="332" y="180" width="110" height="140" rx="4" fill="url(#ha-t1)" opacity=".92" />
      {[[70, 150, 110, 170], [196, 90, 120, 230], [332, 180, 110, 140]].map(([x, y, w, h], b) =>
        Array.from({ length: Math.floor((h - 24) / 30) }).map((_, r) => Array.from({ length: Math.floor(w / 30) }).map((__, c) => <rect key={`${b}${r}${c}`} x={x + 14 + c * 28} y={y + 14 + r * 30} width="14" height="16" rx="2" fill="#fff" opacity={(r + c + b) % 3 === 0 ? 0.85 : 0.35} />)))}
      {/* crane */}
      <path d="M254 90 V30 M254 34 H420 M254 34 L226 56 M420 34 V62" stroke="#0B2545" strokeWidth="4" fill="none" strokeLinecap="round" />
      <rect x="408" y="62" width="24" height="14" rx="3" fill="#2563EB" />
      {/* protective layers */}
      <rect x="40" y="320" width="440" height="22" fill="#C9D4DA" /><rect x="40" y="342" width="440" height="12" fill="#0F8B8D" /><rect x="40" y="354" width="440" height="8" fill="#0B2545" /><rect x="40" y="362" width="440" height="40" rx="0" fill="#9FB0BA" />
      {[60, 130, 200, 270, 340, 410].map((x) => <circle key={x} cx={x} cy={382} r="3" fill="#7E919C" />)}
      {/* water bouncing off the membrane */}
      {[110, 220, 330, 400].map((x, i) => <g key={x} opacity=".9"><path d={`M${x} ${296 - i * 6} q6 10 0 16 q-6 -6 0 -16Z`} fill="#2563EB" /><path d={`M${x + 16} 316 q10 -14 22 -6`} stroke="#2563EB" strokeWidth="2" fill="none" strokeLinecap="round" /></g>)}
      <text x="48" y="412" fontSize="11" fontWeight="700" fill="#0B2545" letterSpacing="2">SLAB · PRIMER · MEMBRANE · SCREED</text>
    </svg>
  );
}

/** Small line icons for the "solutions" cards. */
export function SolutionIcon({ i }: { i: number }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const icons = [
    <g key="0" {...p}><path d="M3 20h18M5 20V9l7-5 7 5v11" /><path d="M9 20v-6h6v6" /></g>,
    <g key="1" {...p}><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11Z" /><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" /></g>,
    <g key="2" {...p}><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4 2.6-2.6Z" /></g>,
    <g key="3" {...p}><path d="M3 18 8 8h8l5 10Z" /><path d="M7 14h10M5.5 17h13" /></g>,
    <g key="4" {...p}><rect x="3" y="9" width="18" height="6" rx="2" /><path d="M7 9V6M12 9V5M17 9V6M7 15v3M12 15v4M17 15v3" /></g>,
  ];
  return <svg className="sx-icon" viewBox="0 0 24 24" aria-hidden="true">{icons[i % icons.length]}</svg>;
}

/** About page illustration shown until a company uploads its own picture. */
export function AboutArt() {
  return (
    <svg className="sx-about-art" viewBox="0 0 400 320" role="img" aria-label="Materials and a finished building">
      <rect width="400" height="320" rx="20" fill="#E3F4F4" />
      <rect x="40" y="70" width="130" height="190" rx="4" fill="#0B2545" /><rect x="190" y="120" width="110" height="140" rx="4" fill="#0F8B8D" />
      {Array.from({ length: 5 }).map((_, r) => [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={56 + c * 38} y={86 + r * 34} width="20" height="20" rx="3" fill="#fff" opacity={(r + c) % 2 ? 0.8 : 0.35} />))}
      {Array.from({ length: 3 }).map((_, r) => [0, 1].map((c) => <rect key={`b${r}${c}`} x={208 + c * 44} y={136 + r * 38} width="22" height="22" rx="3" fill="#fff" opacity={(r + c) % 2 ? 0.8 : 0.4} />))}
      <rect x="20" y="260" width="360" height="14" fill="#2563EB" /><rect x="20" y="274" width="360" height="26" fill="#9FB0BA" />
      <rect x="318" y="196" width="42" height="64" rx="6" fill="#2563EB" /><rect x="324" y="206" width="30" height="20" rx="3" fill="#fff" /><rect x="324" y="232" width="20" height="4" rx="2" fill="#fff" opacity=".7" />
    </svg>
  );
}
